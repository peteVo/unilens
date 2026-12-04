import { z } from "zod";
import { Hono } from "hono";
import { libraryMaxPdfPages } from "../../packages/core/library";
import {
  libraryTextDocumentChars,
  libraryTextPageChars,
  type LibrarySearchHit,
  type LibrarySearchResult,
} from "../../packages/core/library-text";
import { listLibraryTextSources, readLibraryTextSources } from "./library-text-sources";
import { normalizeSearch } from "../../packages/core/search";

type Environment = { Bindings: { DB: D1Database }; Variables: { user: string } };
const idInput = z.string().min(1).max(100);
const projection = z.object({
  pages: z.array(z.object({
    page: z.number().int().min(1).max(libraryMaxPdfPages),
    text: z.string().max(libraryTextPageChars),
  })).max(libraryMaxPdfPages),
  partial: z.boolean(),
}).refine(
  ({ pages }) => new Set(pages.map(({ page }) => page)).size === pages.length &&
    pages.reduce((length, { text }) => length + text.length, 0) <= libraryTextDocumentChars,
  "PDF search text must fit within the limits and have distinct page numbers.",
);

export const libraryText = new Hono<Environment>();

libraryText.put("/revisions/:revision/search-text", async (c) => {
  const { pages, partial } = projection.parse(await c.req.json());
  const user = c.get("user");
  const revision = idInput.parse(c.req.param("revision"));
  const db = c.env.DB;
  const stored = JSON.stringify(pages.filter(({ text }) => text.trim()).sort((a, b) => a.page - b.page));
  if (new TextEncoder().encode(stored).byteLength > 1_800_000)
    return c.json({ error: "PDF search text is too large." }, 413);
  try {
    const result = await db.prepare(
      `INSERT INTO library_revision_text(revision_id,pages,partial)
       SELECT id,?1,?2 FROM library_revisions WHERE user_id=?3 AND id=?4 AND state='ready'
         AND NOT EXISTS (
           SELECT 1 FROM library_revision_text WHERE revision_id=?4
             AND (partial=0 OR (?2=1 AND length(pages)>length(?1)))
         )
       ON CONFLICT(revision_id) DO UPDATE SET pages=excluded.pages,partial=excluded.partial`,
    ).bind(stored, Number(partial), user, revision).run();
    if (!result.meta.changes && !(await db.prepare(
      "SELECT id FROM library_revisions WHERE user_id=? AND id=? AND state='ready'",
    ).bind(user, revision).first()))
      return c.json({ error: "PDF revision not found." }, 404);
  } catch (error) {
    if (error instanceof Error && error.message.includes("library_text_capacity"))
      return c.json({ error: "The PDF text index is full." }, 409);
    throw error;
  }
  return c.json({ ok: true });
});

function sourceQuote(text: string, matchIndex: number) {
  let left = 0;
  let right = text.length;
  // Folding can remove accents or expand a letter. Find the original offset of the match.
  while (left < right) {
    const middle = Math.floor((left + right) / 2);
    if (normalizeSearch(text.slice(0, middle)).length <= matchIndex) left = middle + 1;
    else right = middle;
  }
  const start = Math.max(0, left - 49);
  return text.slice(start, start + 260).trim();
}

libraryText.get("/search", async (c) => {
  const user = c.get("user");
  const course = idInput.parse(c.req.query("course_id"));
  const query = z.string().trim().min(1).max(200).parse(c.req.query("query"));
  const terms = [...new Set(normalizeSearch(query).match(/[\p{L}\p{N}]+/gu) ?? [])];
  if (terms.length > 12) return c.json({ error: "Search at most twelve terms." }, 400);
  const db = c.env.DB;
  if (!(await db.prepare("SELECT id FROM courses WHERE id=? AND user_id=?")
    .bind(course, user).first()))
    return c.json({ error: "Course not found." }, 404);

  const sources = await listLibraryTextSources(db, user, course);

  const hits: LibrarySearchHit[] = [];
  let partial = sources.some((source) => source.partial);
  if (!terms.length) return c.json<LibrarySearchResult>({ hits, partial });

  for await (const { source: { document_id, revision_id, name }, pages, partial: incomplete } of readLibraryTextSources(db, user, course, sources)) {
    partial ||= incomplete;
    for (const page of pages) {
      const searchText = normalizeSearch(page.text);
      if (!terms.every((term) => searchText.includes(term))) continue;
      if (hits.length === 30) return c.json<LibrarySearchResult>({ hits, partial: true });
      hits.push({
        document_id,
        revision_id,
        name,
        page: page.page,
        quote: sourceQuote(page.text, searchText.indexOf(terms[0])),
        ...(page.ocr && { ocr: true }),
      });
    }
  }
  return c.json<LibrarySearchResult>({ hits, partial });
});
