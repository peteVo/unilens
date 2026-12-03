import { Hono, type Context } from "hono";
import { z } from "zod";
import { annotationPage } from "../../packages/core/annotations";
import { libraryTextPageChars } from "../../packages/core/library-text";
import {
  libraryTranslationJobLimit,
  libraryTranslationOutputChars,
  type LibraryPageTranslation,
  type LibraryTranslationRequest,
} from "../../packages/core/library-translation";
import { OllamaCloudStatusError } from "../../packages/core/local-ollama";
import { translateLibraryPage } from "./page-translator";
import { hash } from "./security";

type Environment = {
  Bindings: { DB: D1Database; LOCAL_AI_MODEL?: string };
  Variables: { user: string };
};
type PageRow = {
  page_count: number;
  source_text: string | null;
  index_partial: number | null;
  status: "running" | "ready" | "failed" | null;
  source_hash: string | null;
  lease_until: number | null;
  text: string | null;
  partial: number | null;
  preserved: number | null;
  uncertain: number | null;
};
type PageSnapshot =
  | { code: 400 | 404; error: string }
  | {
      code: 200;
      text: string;
      digest: string;
      running: boolean;
      translation: LibraryPageTranslation;
    };

const idInput = z.string().regex(/^[A-Za-z0-9_-]{1,100}$/);
const language = z.enum(["en", "de", "vi"]);
const requestInput = z.object({
  page: annotationPage,
  source_language: language,
  target_language: language,
}).refine(({ source_language, target_language }) => source_language !== target_language);
const queryInput = z.object({
  page: z.string().regex(/^[1-9]\d{0,2}$/).transform(Number),
  source_language: language,
  target_language: language,
}).pipe(requestInput);
const translationOutput = z.object({
  text: z.string().min(1).max(libraryTranslationOutputChars).refine((value) => !!value.trim()),
  partial: z.boolean(),
  preserved: z.boolean(),
  uncertain: z.boolean(),
});
const leaseMs = 125_000;

const sameIndexedPage = `
  SELECT 1 FROM library_revisions r
  JOIN library_revision_text t ON t.revision_id=r.id
  JOIN json_each(t.pages) p ON json_extract(p.value,'$.page')=?3
  WHERE r.id=?1 AND r.user_id=?2 AND r.state='ready' AND ?3<=r.page_count
    AND json_extract(p.value,'$.text')=?6
`;
const jobKey = "revision_id=?1 AND user_id=?2 AND page=?3 AND source_language=?4 AND target_language=?5";

function jobParameters(revision: string, user: string, input: LibraryTranslationRequest) {
  return [revision, user, input.page, input.source_language, input.target_language] as const;
}

async function readPage(c: Context<Environment>, revision: string, input: LibraryTranslationRequest): Promise<PageSnapshot> {
  const row = await c.env.DB.prepare(
    `SELECT r.page_count,json_extract(p.value,'$.text') AS source_text,t.partial AS index_partial,
            j.status,j.source_hash,j.lease_until,j.text,j.partial,j.preserved,j.uncertain
     FROM library_revisions r
     LEFT JOIN library_revision_text t ON t.revision_id=r.id
     LEFT JOIN json_each(t.pages) p ON json_extract(p.value,'$.page')=?3
     LEFT JOIN library_page_translations j ON j.revision_id=r.id AND j.user_id=r.user_id
       AND j.page=?3 AND j.source_language=?4 AND j.target_language=?5
     WHERE r.id=?1 AND r.user_id=?2 AND r.state='ready'`,
  ).bind(...jobParameters(revision, c.get("user"), input)).first<PageRow>();
  if (!row) return { code: 404, error: "PDF revision not found." };
  if (input.page > row.page_count) return { code: 400, error: "The selected page is outside this PDF revision." };
  const text = typeof row.source_text === "string" && row.source_text.length <= libraryTextPageChars &&
    row.source_text.trim() ? row.source_text : "";
  const digest = text ? await hash(text) : "";
  const running = row.status === "running" && (row.lease_until ?? 0) > Date.now();
  const partial = !!row.index_partial;
  let translation: LibraryPageTranslation;
  if (!digest) translation = { ...input, status: "unavailable" };
  else if (!row.status) translation = { ...input, status: "untranslated" };
  else if (row.source_hash !== digest) translation = { ...input, status: "stale" };
  else if (row.status === "ready" && row.text) {
    translation = {
      ...input, status: "ready", text: row.text, partial: !!row.partial || partial,
      preserved: !!row.preserved, uncertain: !!row.uncertain,
    };
  } else translation = { ...input, status: running ? "running" : "failed" };
  return { code: 200, text, digest, running, translation };
}

export const libraryTranslations = new Hono<Environment>();

libraryTranslations.get("/:revision/translation", async (c) => {
  const revision = idInput.parse(c.req.param("revision"));
  const input = queryInput.parse(c.req.query());
  const source = await readPage(c, revision, input);
  return source.code === 200
    ? c.json<LibraryPageTranslation>(source.translation)
    : c.json({ error: source.error }, source.code);
});

libraryTranslations.post("/:revision/translation", async (c) => {
  const revision = idInput.parse(c.req.param("revision"));
  const input = requestInput.parse(await c.req.json());
  const source = await readPage(c, revision, input);
  if (source.code !== 200) return c.json({ error: source.error }, source.code);
  if (!source.text || source.translation.status === "ready")
    return c.json<LibraryPageTranslation>(source.translation);
  const running: LibraryPageTranslation = { ...input, status: "running" };
  if (source.running) return c.json<LibraryPageTranslation>(running);
  const model = c.env.LOCAL_AI_MODEL?.trim();
  if (!model) return c.json({ error: "The local AI is unavailable." }, 503);
  const signal = c.req.raw.signal;
  if (signal.aborted) return c.json({ error: "Request cancelled." }, 408);

  const db = c.env.DB;
  const params = jobParameters(revision, c.get("user"), input);
  const now = Date.now();
  const token = crypto.randomUUID();
  const claim = await db.prepare(
    `INSERT INTO library_page_translations(
       revision_id,user_id,page,source_language,target_language,source_hash,status,attempt_token,lease_until
     )
     SELECT ?1,?2,?3,?4,?5,?7,'running',?8,?9
     WHERE EXISTS (${sameIndexedPage})
       AND NOT EXISTS (SELECT 1 FROM library_page_translations WHERE user_id=?2 AND lease_until>?10)
       AND (EXISTS (SELECT 1 FROM library_page_translations WHERE ${jobKey})
            OR (SELECT COUNT(*) FROM library_page_translations WHERE user_id=?2)<?11)
     ON CONFLICT(revision_id,page,source_language,target_language) DO UPDATE SET
       source_hash=excluded.source_hash,status='running',attempt_token=excluded.attempt_token,
       lease_until=excluded.lease_until,text='',partial=0,preserved=0,uncertain=0
     WHERE library_page_translations.status<>'ready'
       OR library_page_translations.source_hash<>excluded.source_hash`,
  ).bind(...params, source.text, source.digest, token, now + leaseMs, now, libraryTranslationJobLimit).run();
  if (!claim.meta.changes) {
    const latest = await readPage(c, revision, input);
    if (latest.code !== 200) return c.json({ error: latest.error }, latest.code);
    if (latest.running) return c.json<LibraryPageTranslation>(running);
    if (latest.translation.status === "ready" || latest.digest !== source.digest)
      return c.json<LibraryPageTranslation>(latest.translation);
    return c.json({ error: "Another translation is running or this account has reached its translation limit." }, 409);
  }

  const release = () => db.prepare(
    `UPDATE library_page_translations SET status='failed',attempt_token=NULL,lease_until=NULL
     WHERE ${jobKey} AND status='running' AND attempt_token=?6`,
  ).bind(...params, token).run();
  let cloudFailure: OllamaCloudStatusError | undefined;
  let published = false;
  try {
    signal.throwIfAborted();
    const translated = translationOutput.parse(await translateLibraryPage(
      model, source.text, input.source_language, input.target_language, signal,
    ));
    signal.throwIfAborted();
    const saved = await db.prepare(
      `UPDATE library_page_translations SET status='ready',attempt_token=NULL,lease_until=NULL,
         text=?9,partial=?10,preserved=?11,uncertain=?12
       WHERE ${jobKey} AND status='running' AND attempt_token=?7 AND lease_until>?8
         AND EXISTS (${sameIndexedPage})`,
    ).bind(...params, source.text, token, Date.now(), translated.text,
      Number(translated.partial), Number(translated.preserved), Number(translated.uncertain)).run();
    published = !!saved.meta.changes;
  } catch (error) {
    if (error instanceof OllamaCloudStatusError) cloudFailure = error;
  }
  if (!published) {
    const failed = await release();
    if (failed.meta.changes && cloudFailure) return c.json({ error: cloudFailure.message }, 503);
  }
  const latest = await readPage(c, revision, input);
  return latest.code === 200
    ? c.json<LibraryPageTranslation>(latest.translation)
    : c.json({ error: latest.error }, latest.code);
});
