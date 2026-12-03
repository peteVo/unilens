import { Hono } from "hono";
import { z } from "zod";
import { annotationPage, annotationRegion } from "../../packages/core/annotations";
import {
  libraryContextMaxQuotes,
  libraryContextQuoteChars,
  type LibraryContextAnswer,
} from "../../packages/core/library-context";
import { libraryTextPageChars } from "../../packages/core/library-text";
import { OllamaCloudStatusError } from "../../packages/core/local-ollama";
import { answerInput, type Passage } from "../../packages/core/materials";
import { answerCourse } from "./assistant";

type Environment = {
  Bindings: { DB: D1Database; LOCAL_AI_MODEL?: string };
  Variables: { user: string };
};
const idInput = z.string().regex(/^[A-Za-z0-9_-]{1,100}$/);
const quotesInput = z
  .array(z.string().max(libraryContextQuoteChars).refine((value) => !!value.trim()))
  .min(1)
  .max(libraryContextMaxQuotes)
  .refine((quotes) =>
    quotes.reduce((length, quote) => length + quote.length, 0) <= libraryContextQuoteChars,
  );
const questionInput = answerInput.pick({ question: true }).extend({
  language: z.enum(["en", "de", "vi"]),
  page: annotationPage,
  evidence: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("text"), quotes: quotesInput }),
    z.object({ kind: z.literal("region"), quotes: quotesInput, region: annotationRegion }),
  ]),
});
const selectionNotIndexed: LibraryContextAnswer = {
  answer: "",
  supported: false,
  reason: "selection_not_indexed",
  citations: [],
};

function originalSnippets(pageText: string, quotes: string[]) {
  const offsets = new Uint32Array(pageText.length);
  let length = 0;
  const searchable = pageText.replace(/\s+|\S+/g, (part, start: number) => {
    if (/^\s/.test(part)) {
      offsets[length++] = start;
      return " ";
    }
    for (let index = 0; index < part.length; index++) offsets[length++] = start + index;
    return part;
  });
  const snippets: string[] = [];
  let total = 0;
  for (const quote of quotes) {
    const collapsed = quote.trim().replace(/\s+/g, " ");
    const start = searchable.indexOf(collapsed);
    if (start === -1) return null;
    const original = pageText.slice(offsets[start], offsets[start + collapsed.length - 1] + 1);
    total += original.length;
    if (total > libraryContextQuoteChars) return null;
    snippets.push(original);
  }
  return snippets;
}

export const libraryContext = new Hono<Environment>();

libraryContext.post("/:revision/ask", async (c) => {
  const revision = idInput.parse(c.req.param("revision"));
  const { question, language, page, evidence } = questionInput.parse(await c.req.json());
  const source = await c.env.DB.prepare(
    `SELECT r.name,json_extract(p.value,'$.text') AS text
     FROM library_revisions r
     LEFT JOIN library_revision_text t ON t.revision_id=r.id
     LEFT JOIN json_each(t.pages) p ON json_extract(p.value,'$.page')=?
     WHERE r.user_id=? AND r.id=? AND r.state='ready'`,
  ).bind(page, c.get("user"), revision).first<{ name: string; text: string | null }>();
  if (!source) return c.json({ error: "PDF revision not found." }, 404);
  const snippets = typeof source.text === "string" && source.text.length <= libraryTextPageChars
    ? originalSnippets(source.text, evidence.quotes)
    : null;
  if (!snippets) return c.json(selectionNotIndexed);
  if (!c.env.LOCAL_AI_MODEL)
    return c.json({ error: "The local AI is unavailable." }, 503);

  const passages: Passage[] = snippets.map((text, index) => ({
    id: String(index + 1),
    material_id: revision,
    name: source.name,
    source_url: "",
    page,
    text,
  }));
  try {
    const { answer, supported, citations } = await answerCourse(
      c.env.LOCAL_AI_MODEL, question, language, passages, c.req.raw.signal,
    );
    return c.json<LibraryContextAnswer>({
      answer,
      supported,
      citations: citations.map(({ id, quote }) => ({
        id, revision_id: revision, name: source.name, page, quote,
      })),
    });
  } catch (error) {
    if (error instanceof OllamaCloudStatusError)
      return c.json({ error: error.message }, 503);
    if (error instanceof TypeError ||
        (error instanceof Error && (error.message === "Local AI unavailable" ||
          error.name === "TimeoutError" || error.name === "AbortError")))
      return c.json({ error: "The local AI is unavailable." }, 503);
    return c.json({ error: "The answer could not be verified against the selected evidence." }, 502);
  }
});
