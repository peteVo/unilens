import type { DocumentPage } from "../../packages/core/deadlines";
import { availableMaterial } from "../../packages/core/materials";

export type LibraryTextSource = {
  document_id: string;
  revision_id: string | null;
  name: string;
  bytes: number | null;
  partial: number;
  created_at: string;
  page_count: number | null;
};

export async function listLibraryTextSources(db: D1Database, user: string, course: string) {
  const { results } = await db.prepare(
    `SELECT r.document_id,r.id AS revision_id,r.name,length(CAST(t.pages AS BLOB)) AS bytes,
         COALESCE(t.partial,1) AS partial,r.created_at,r.page_count
     FROM library_revisions r LEFT JOIN library_revision_text t ON t.revision_id=r.id
     WHERE r.user_id=?1 AND r.course_id=?2 AND r.state='ready'
     UNION ALL SELECT id,NULL,name,length(CAST(pages AS BLOB)),0,created_at,NULL FROM materials
     WHERE user_id=?1 AND course_id=?2 AND ${availableMaterial}
     ORDER BY name,document_id,revision_id`,
  ).bind(user, course).all<LibraryTextSource>();
  return results;
}

export async function* readLibraryTextSources(
  db: D1Database,
  user: string,
  course: string,
  sources: LibraryTextSource[],
) {
  const textSources = sources.filter(({ bytes }) => bytes !== null && bytes > 2);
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
    for (const source of group) {
      const { document_id, revision_id } = source;
      const saved = byId.get(revision_id ? "1/" + revision_id : "0/" + document_id);
      const pages = saved ? JSON.parse(saved) as DocumentPage[] : [];
      const pageCount = source.page_count;
      const readable = pageCount === null ? pages
        : pages.filter(({ page }) => page !== null && Number.isInteger(page) && page >= 1 && page <= pageCount);
      yield { source, pages: readable, partial: !saved || readable.length !== pages.length };
    }
  }
}
