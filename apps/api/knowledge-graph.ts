import { Hono } from "hono";
import { z } from "zod";
import {
  knowledgeGraphCreate,
  knowledgeGraphEdit,
  knowledgeGraphLimit,
  knowledgeGraphRelation,
  knowledgeGraphWorkspace,
  type KnowledgeGraphRelation,
} from "../../packages/core/knowledge-graph";
import { studyCourseId } from "../../packages/core/study";

type Environment = { Bindings: { DB: D1Database }; Variables: { user: string } };
type RelationRow = Omit<KnowledgeGraphRelation, "source"> & { source: string };
const idInput = z.string().uuid();
const versionInput = z.coerce.number().int().positive();
const fields = `id,course_id,target_course_id,from_topic,to_topic,kind,confidence,source_card_id,
  source,source_prompt,source_topic,version,created_at,updated_at`;

export const knowledgeGraph = new Hono<Environment>();

function decode(row: RelationRow) {
  return knowledgeGraphRelation.parse({ ...row, source: JSON.parse(row.source) });
}

function ownedCourse(db: D1Database, user: string, course: string) {
  return db.prepare("SELECT id FROM courses WHERE id=? AND user_id=?").bind(course, user).first();
}

knowledgeGraph.get("/", async (c) => {
  const user = c.get("user");
  const db = c.env.DB;
  const scope = c.req.query("all");
  if (scope !== undefined && scope !== "1") return c.json({ error: "Invalid graph scope." }, 400);
  const course = scope === "1" ? null : studyCourseId.parse(c.req.query("course_id"));
  if (course && !(await ownedCourse(db, user, course))) return c.json({ error: "Course not found." }, 404);
  const { results } = await db.prepare(
    `SELECT ${fields} FROM study_relations
     WHERE user_id=?1 AND (?2 IS NULL OR (course_id=?2 AND target_course_id=?2))
     ORDER BY course_id,target_course_id,from_topic,to_topic,id LIMIT ?3`,
  ).bind(user, course, knowledgeGraphLimit).all<RelationRow>();
  return c.json(knowledgeGraphWorkspace.parse({ relations: results.map(decode) }));
});

knowledgeGraph.post("/relations", async (c) => {
  const input = knowledgeGraphCreate.parse(await c.req.json());
  const user = c.get("user");
  const db = c.env.DB;
  const target = input.target_course_id ?? input.course_id;
  const sourceCourse = await ownedCourse(db, user, input.course_id);
  if (!sourceCourse || (target !== input.course_id && !(await ownedCourse(db, user, target))))
    return c.json({ error: "Course not found." }, 404);
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  try {
    const inserted = await db.prepare(
      `INSERT INTO study_relations(id,user_id,course_id,target_course_id,from_topic,to_topic,kind,confidence,
         source_card_id,source,source_prompt,source_topic,version,created_at,updated_at)
       SELECT ?1,c.user_id,c.course_id,?4,?5,?6,?7,?8,c.id,c.source,
         json_extract(c.content,'$.prompt'),json_extract(c.content,'$.topic'),1,?10,?10
       FROM study_cards c WHERE c.user_id=?2 AND c.course_id=?3 AND c.id=?9 AND c.archived=0
         AND EXISTS (SELECT 1 FROM courses WHERE id=?4 AND user_id=?2)
       RETURNING ${fields}`,
    ).bind(id, user, input.course_id, target, input.from_topic, input.to_topic, input.kind,
      input.confidence, input.source_card_id, now).first<RelationRow>();
    if (!inserted)
      return c.json({ error: "The evidence card is unavailable or archived." }, 409);
    return c.json(decode(inserted), 201);
  } catch (error) {
    if (error instanceof Error && error.message.includes("relation_capacity"))
      return c.json({ error: "The concept relation limit has been reached." }, 409);
    if (error instanceof Error && error.message.includes("UNIQUE"))
      return c.json({ error: "This concept relation already exists." }, 409);
    throw error;
  }
});

knowledgeGraph.patch("/relations/:id", async (c) => {
  const id = idInput.parse(c.req.param("id"));
  const input = knowledgeGraphEdit.parse(await c.req.json());
  const user = c.get("user");
  const db = c.env.DB;
  try {
    const updated = await db.prepare(
      `UPDATE study_relations SET kind=?,confidence=?,version=version+1,updated_at=?
       WHERE id=? AND user_id=? AND version=? RETURNING ${fields}`,
    ).bind(input.kind, input.confidence, new Date().toISOString(), id, user, input.expected_version).first<RelationRow>();
    if (updated) return c.json(decode(updated));
  } catch (error) {
    if (error instanceof Error && error.message.includes("UNIQUE"))
      return c.json({ error: "This concept relation already exists." }, 409);
    throw error;
  }
  const owned = await db.prepare("SELECT id FROM study_relations WHERE id=? AND user_id=?").bind(id, user).first();
  if (!owned) return c.json({ error: "Concept relation not found." }, 404);
  return c.json({ error: "Concept relation has changed." }, 409);
});

knowledgeGraph.delete("/relations/:id", async (c) => {
  const id = idInput.parse(c.req.param("id"));
  const user = c.get("user");
  const version = versionInput.parse(c.req.query("version"));
  const db = c.env.DB;
  const deleted = await db.prepare(
    "DELETE FROM study_relations WHERE id=? AND user_id=? AND version=?",
  ).bind(id, user, version).run();
  if (deleted.meta.changes) return c.body(null, 204);
  const owned = await db.prepare("SELECT id FROM study_relations WHERE id=? AND user_id=?").bind(id, user).first();
  if (!owned) return c.json({ error: "Concept relation not found." }, 404);
  return c.json({ error: "Concept relation has changed." }, 409);
});
