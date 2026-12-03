import { Hono } from "hono";
import { z } from "zod";

type Environment = { Bindings: { DB: D1Database }; Variables: { user: string } };
type Location = {
  user_id: string;
  course_id: string;
  source_id: string;
  relative_path: string;
  sha256: string;
};

export const mappedOriginal = new Hono<Environment>();

mappedOriginal.get("/:materialId/location", async (c) => {
  const url = new URL(c.req.url);
  const material = z.string().regex(/^[A-Za-z0-9_-]{1,100}$/).parse(c.req.param("materialId"));
  if (url.hostname !== "127.0.0.1" || url.pathname !== `/api/library/mapped/${material}/location`)
    return c.json({ error: "Mapped original unavailable." }, 404);
  const location = await c.env.DB.prepare(
    `WITH matching AS (
       SELECT m.user_id,m.course_id,f.source_id,f.relative_path,f.file_hash AS sha256
       FROM materials m
       JOIN material_files f ON f.user_id=m.user_id AND f.state='available'
       JOIN sources s ON s.id=f.source_id AND s.user_id=f.user_id AND s.kind='folder'
       WHERE m.id=? AND m.user_id=? AND m.managed=1
         AND length(f.file_hash)=64 AND f.file_hash NOT GLOB '*[^0-9a-f]*'
         AND length(f.relative_path) BETWEEN 1 AND 32767
         AND (f.material_id=m.id OR EXISTS (
           SELECT 1 FROM json_each(f.material_ids) WHERE value=m.id
         ))
     )
     SELECT *, (SELECT COUNT(DISTINCT sha256) FROM matching) AS revisions
     FROM matching ORDER BY source_id COLLATE BINARY,relative_path COLLATE BINARY LIMIT 1`,
  ).bind(material, c.get("user")).first<Location & { revisions: number }>();
  if (!location) return c.json({ error: "Mapped original unavailable." }, 404);
  // Text deduplication can associate distinct original files with one material ID.
  const { revisions, ...locator } = location;
  if (revisions !== 1) return c.json({ error: "Mapped original unavailable." }, 409);
  if (/^(?:[/\\]|[A-Za-z]:[/\\])/.test(locator.relative_path))
    return c.json({ error: "Mapped original unavailable." }, 404);
  return c.json(locator);
});
