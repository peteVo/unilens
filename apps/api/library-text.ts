import { z } from "zod";
import { Hono } from "hono";
import type { DocumentPage } from "../../packages/core/deadlines";
import { libraryMaxPdfPages } from "../../packages/core/library";
import {
  libraryTextDocumentChars,
  libraryTextPageChars,
  type LibrarySearchHit,
  type LibrarySearchResult,
} from "../../packages/core/library-text";
import { availableMaterial } from "../../packages/core/materials";
import { normalizeSearch } from "../../packages/core/search";

type Environment = { Bindings: { DB: D1Database }; Variables: { user: string } };
type Source = {
  document_id: string;
  revision_id: string | null;
  name: string;
  bytes: number | null;
  partial: number;
};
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

  const { results } = await db.prepare(
    `SELECT r.document_id,r.id AS revision_id,r.name,length(CAST(t.pages AS BLOB)) AS bytes,
         COALESCE(t.partial,1) AS partial
     FROM library_revisions r LEFT JOIN library_revision_text t ON t.revision_id=r.id
     WHERE r.user_id=?1 AND r.course_id=?2 AND r.state='ready'
     UNION ALL SELECT id,NULL,name,length(CAST(pages AS BLOB)),0 FROM materials
     WHERE user_id=?1 AND course_id=?2 AND ${availableMaterial}
     ORDER BY name,document_id,revision_id`,
  ).bind(user, course).all<Source>();

  const hits: LibrarySearchHit[] = [];
  let partial = results.some((source) => source.partial);
  if (!terms.length) return c.json<LibrarySearchResult>({ hits, partial });

  const textSources = results.filter(({ bytes }) => bytes !== null && bytes > 2);
  const readPages = db.prepare(
    `SELECT t.revision_id AS id,t.pages,1 AS uploaded FROM library_revision_text t
     JOIN library_revisions r ON r.id=t.revision_id
     JOIN json_each(?3) AS requested ON r.id=requested.key
     WHERE r.user_id=?1 AND r.course_id=?2 AND r.state='ready'
       AND length(CAST(t.pages AS BLOB))<=requested.value
     UNION ALL SELECT materials.id,pages,0 FROM materials
     JOIN json_each(?4) AS requested ON materials.id=requested.key
     WHERE user_id=?1 AND course_id=?2 AND ${availableMaterial}
       AND length(CAST(pages AS BLOB))<=requested.value`,
  );
  for (let offset = 0; offset < textSources.length;) {
    let end = offset + 1;
    let bytes = textSources[offset].bytes ?? 0;
    for (; end < textSources.length; end++) {
      const next = textSources[end].bytes ?? 0;
      if (bytes + next > 1_800_000) break;
      bytes += next;
    }
    const group = textSources.slice(offset, end);
    offset = end;
    const revisions = new Map<string, number>();
    const materials = new Map<string, number>();
    for (const { document_id, revision_id, bytes } of group) {
      (revision_id ? revisions : materials).set(revision_id ?? document_id, bytes ?? 0);
    }
    const { results: rows } = await readPages.bind(user, course,
      JSON.stringify(Object.fromEntries(revisions)),
      JSON.stringify(Object.fromEntries(materials)),
    ).all<{ id: string; pages: string; uploaded: number }>();
    const byId = new Map(rows.map(({ id, pages, uploaded }) => [uploaded + "/" + id, pages]));
    for (const { document_id, revision_id, name } of group) {
      const pages = byId.get(revision_id ? "1/" + revision_id : "0/" + document_id);
      if (!pages) {
        partial = true;
        continue;
      }
      for (const page of JSON.parse(pages) as DocumentPage[]) {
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
  }
  return c.json<LibrarySearchResult>({ hits, partial });
});
