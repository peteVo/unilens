import { Hono } from "hono";
import { base64url, jwtVerify, SignJWT } from "jose";
import { z } from "zod";
import type {
  ExternalCourseConsent,
  ExternalCourseInput,
  ExternalCourseReview,
} from "../../packages/core/external-course";
import {
  answerInput,
  availableMaterial,
  selectPassages,
  type CourseAnswer,
  type Material,
  type Passage,
} from "../../packages/core/materials";
import { answerGrounded } from "./assistant";
import { createOpenAIProvider } from "./openai-course-provider";
import { equal } from "./security";

type Bindings = {
  DB: D1Database;
  SESSION_SECRET: string;
  COURSE_OPENAI_API_KEY?: string;
  COURSE_OPENAI_MODEL?: string;
};

const questionInput = answerInput.extend({ language: z.enum(["en", "de", "vi"]) });
const consentInput = questionInput.extend({
  ticket: z.string().min(1).max(2048),
  consent: z.literal(true),
});
const claims = z.object({
  jti: z.uuid(),
  exp: z.number().int().positive(),
  digest: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
});
const issuer = "unilens:assistant-external:v1";
const ticketSeconds = 5 * 60;
const budgetWindow = 24 * 60 * 60 * 1000;
const accountAttemptLimit = 3;
const workspaceAttemptLimit = 12;
const encoder = new TextEncoder();
const reviewAgain = { error: "Review the excerpts again before sending them." };
const unavailable = { error: "External course questions are unavailable." };

function providerConfig(env: Bindings) {
  const model = env.COURSE_OPENAI_MODEL?.trim();
  const apiKey = env.COURSE_OPENAI_API_KEY?.trim();
  return model && apiKey ? { model, apiKey } : undefined;
}

function ticketKey(secret: string) {
  return encoder.encode(issuer + ":ticket\0" + secret);
}

async function reviewDigest(
  secret: string,
  { course_id, question, language }: ExternalCourseInput,
  model: string,
  passages: Passage[],
) {
  const key = await crypto.subtle.importKey(
    "raw", encoder.encode(issuer + ":snapshot\0" + secret),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
  );
  const snapshot = encoder.encode(JSON.stringify([course_id, question, language, model, passages]));
  return base64url.encode(new Uint8Array(await crypto.subtle.sign("HMAC", key, snapshot)));
}

async function readTicket(secret: string, user: string, ticket: string) {
  try {
    const { payload } = await jwtVerify(ticket, ticketKey(secret), {
      algorithms: ["HS256"],
      issuer,
      subject: user,
      maxTokenAge: ticketSeconds,
      requiredClaims: ["exp", "jti", "digest"],
    });
    return claims.parse(payload);
  } catch {
    return undefined;
  }
}

async function ownedPassages(db: D1Database, user: string, input: ExternalCourseInput) {
  if (!(await db.prepare("SELECT id FROM courses WHERE id=? AND user_id=?")
    .bind(input.course_id, user).first())) return null;
  const rows = await db.prepare(
    `SELECT id,course_id,name,source_url,pages,created_at FROM materials
     WHERE user_id=? AND course_id=? AND ${availableMaterial} ORDER BY created_at,id`,
  ).bind(user, input.course_id).all<Omit<Material, "pages"> & { pages: string }>();
  return selectPassages(
    rows.results.map((row) => ({ ...row, pages: JSON.parse(row.pages) })),
    input.question,
  );
}

async function claimAttempt(db: D1Database, user: string, ticket: string, now: number) {
  const cutoff = now - budgetWindow;
  const [, claim] = await db.batch([
    db.prepare("DELETE FROM assistant_external_attempts WHERE attempted_at<=?").bind(cutoff),
    db.prepare(
      `INSERT INTO assistant_external_attempts(ticket_id,user_id,attempted_at)
       SELECT ?1,?2,?3 WHERE (
         SELECT COUNT(*) FROM assistant_external_attempts WHERE user_id=?2 AND attempted_at>?4
       )<?5 AND (
         SELECT COUNT(*) FROM assistant_external_attempts WHERE attempted_at>?4
       )<?6 ON CONFLICT(ticket_id) DO NOTHING`,
    ).bind(ticket, user, now, cutoff, accountAttemptLimit, workspaceAttemptLimit),
  ]);
  if (claim.meta.changes) return "claimed";
  const used = await db.prepare("SELECT 1 FROM assistant_external_attempts WHERE ticket_id=? AND user_id=?")
    .bind(ticket, user).first();
  return used ? "used" : "limited";
}

export const assistantExternal = new Hono<{ Bindings: Bindings; Variables: { user: string } }>();

assistantExternal.get("/status", (c) => c.json({ enabled: !!providerConfig(c.env) }));

assistantExternal.post("/preview", async (c) => {
  const config = providerConfig(c.env);
  if (!config) return c.json(unavailable, 503);
  const input: ExternalCourseInput = questionInput.parse(await c.req.json());
  const user = c.get("user");
  const passages = await ownedPassages(c.env.DB, user, input);
  if (!passages) return c.json({ error: "Course not found" }, 404);
  if (!passages.length) return c.json<ExternalCourseReview>({ kind: "unsupported" });

  const issued = Math.floor(Date.now() / 1000);
  const expires = issued + ticketSeconds;
  const digest = await reviewDigest(c.env.SESSION_SECRET, input, config.model, passages);
  const ticket = await new SignJWT({ digest })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer(issuer)
    .setSubject(user)
    .setJti(crypto.randomUUID())
    .setIssuedAt(issued)
    .setExpirationTime(expires)
    .sign(ticketKey(c.env.SESSION_SECRET));
  return c.json<ExternalCourseReview>({
    kind: "review", ticket, expires_at: new Date(expires * 1000).toISOString(),
    question: input.question,
    excerpts: passages.map(({ id, text, name, page }) => ({ id, text, name, page })),
  });
});

assistantExternal.post("/ask", async (c) => {
  const config = providerConfig(c.env);
  if (!config) return c.json(unavailable, 503);
  const input: ExternalCourseConsent = consentInput.parse(await c.req.json());
  const user = c.get("user");
  const ticket = await readTicket(c.env.SESSION_SECRET, user, input.ticket);
  if (!ticket) return c.json(reviewAgain, 409);

  const passages = await ownedPassages(c.env.DB, user, input);
  if (!passages) return c.json({ error: "Course not found" }, 404);
  const digest = await reviewDigest(c.env.SESSION_SECRET, input, config.model, passages);
  const now = Date.now();
  const expires = ticket.exp * 1000;
  if (!passages.length || !equal(digest, ticket.digest) || now >= expires)
    return c.json(reviewAgain, 409);
  if (c.req.raw.signal.aborted) return c.json({ error: "Request cancelled." }, 408);

  const claim = await claimAttempt(c.env.DB, user, ticket.jti, now);
  if (claim === "used" || Date.now() >= expires) return c.json(reviewAgain, 409);
  if (claim === "limited")
    return c.json({
      error: "External course questions are limited to three attempts per account and twelve per workspace in 24 hours.",
    }, 429);

  const redacted = passages.map(({ id, text }) => ({
    id, text, material_id: "", name: "", page: null, source_url: "",
  }));
  try {
    const answer = await answerGrounded(
      createOpenAIProvider(config.model, config.apiKey),
      input.question, input.language, redacted, c.req.raw.signal,
    );
    const sources = new Map(passages.map((passage) => [passage.id, passage]));
    return c.json<CourseAnswer>({
      ...answer,
      citations: answer.citations.map(({ id, quote }) => ({ ...sources.get(id)!, quote })),
    });
  } catch {
    return c.json({ error: "The external course answer could not be verified. No answer was shown." }, 502);
  }
});
