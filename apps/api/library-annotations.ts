import { Hono } from "hono";
import { z } from "zod";
import {
  annotationInput,
  annotationPage,
  annotationRegion,
  annotationText,
  type PdfAnnotation,
} from "../../packages/core/annotations";

type Environment = { Bindings: { DB: D1Database }; Variables: { user: string } };
type StoredAnnotation = Omit<PdfAnnotation, "region"> & { region: string | null };
const idInput = z.string().regex(/^[A-Za-z0-9_-]{1,100}$/);
const pageInput = z.string().regex(/^[1-9]\d{0,2}$/).transform(Number).pipe(annotationPage);

export const libraryAnnotations = new Hono<Environment>();

libraryAnnotations.get("/:revision/annotations", async (c) => {
  const revision = idInput.parse(c.req.param("revision"));
  const user = c.get("user");
  const page = pageInput.parse(c.req.query("page"));
  const db = c.env.DB;
  const ready = await db.prepare(
    "SELECT id FROM library_revisions WHERE user_id=? AND id=? AND state='ready'",
  ).bind(user, revision).first();
  if (!ready) return c.json({ error: "PDF revision not found." }, 404);
  const { results } = await db.prepare(
    `SELECT a.id,a.page,a.note,a.quote,a.region,a.created_at,a.updated_at
     FROM library_annotations a JOIN library_revisions r ON r.id=a.revision_id
     WHERE r.user_id=? AND r.id=? AND r.state='ready' AND a.page=?
     ORDER BY a.created_at,a.id`,
  ).bind(user, revision, page).all<StoredAnnotation>();
  const annotations: PdfAnnotation[] = results.map(({ region, ...annotation }) => ({
    ...annotation,
    region: region === null ? null : annotationRegion.parse(JSON.parse(region)),
  }));
  return c.json({ annotations });
});

libraryAnnotations.post("/:revision/annotations", async (c) => {
  const input = annotationInput.parse(await c.req.json());
  const revision = idInput.parse(c.req.param("revision"));
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  try {
    const result = await c.env.DB.prepare(
      `INSERT INTO library_annotations(id,revision_id,page,note,quote,region,created_at,updated_at)
       SELECT ?,id,?,?,?,?,?,? FROM library_revisions WHERE user_id=? AND id=? AND state='ready'`,
    ).bind(
      id, input.page, input.note, input.quote,
      input.region ? JSON.stringify(input.region) : null,
      now, now, c.get("user"), revision,
    ).run();
    if (!result.meta.changes) return c.json({ error: "PDF revision not found." }, 404);
  } catch (error) {
    if (error instanceof Error && error.message.includes("annotation_capacity"))
      return c.json({ error: "The annotation limit has been reached." }, 409);
    throw error;
  }
  const annotation: PdfAnnotation = { id, ...input, created_at: now, updated_at: now };
  return c.json(annotation, 201);
});

libraryAnnotations.patch("/:revision/annotations/:annotation", async (c) => {
  const { note } = z.object({ note: annotationText }).parse(await c.req.json());
  const updated = await c.env.DB.prepare(
    `UPDATE library_annotations SET note=?,updated_at=?
     WHERE id=? AND revision_id IN (
       SELECT id FROM library_revisions WHERE user_id=? AND id=? AND state='ready'
     )`,
  ).bind(
    note,
    new Date().toISOString(),
    idInput.parse(c.req.param("annotation")),
    c.get("user"),
    idInput.parse(c.req.param("revision")),
  ).run();
  if (!updated.meta.changes) return c.json({ error: "Annotation not found." }, 404);
  return c.json({ ok: true });
});

libraryAnnotations.delete("/:revision/annotations/:annotation", async (c) => {
  const deleted = await c.env.DB.prepare(
    `DELETE FROM library_annotations WHERE id=? AND revision_id IN (
       SELECT id FROM library_revisions WHERE user_id=? AND id=? AND state='ready'
     )`,
  ).bind(
    idInput.parse(c.req.param("annotation")),
    c.get("user"),
    idInput.parse(c.req.param("revision")),
  ).run();
  if (!deleted.meta.changes) return c.json({ error: "Annotation not found." }, 404);
  return c.json({ ok: true });
});
