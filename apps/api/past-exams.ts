import { Hono } from "hono";
import { z } from "zod";
import {
  pastExam,
  pastExamCourse,
  pastExamEdit,
  pastExamImport,
  pastExamLimit,
  type PastExam,
  type PastExamIndex,
} from "../../packages/core/past-exams";

type Environment = { Bindings: { DB: D1Database }; Variables: { user: string } };
type ExamRow = Omit<PastExam, "archived" | "available"> & { archived: number; available: number };
const idInput = z.string().uuid();
const examFields = "id,course_id,document_id,revision_id,page,source_name,source_url,sha256,title,sitting_day,provenance_note,archived,version,created_at,updated_at";
const availability = `EXISTS (
  SELECT 1 FROM library_revisions r
  WHERE r.id=past_exams.revision_id AND r.document_id=past_exams.document_id
    AND r.user_id=past_exams.user_id AND r.course_id=past_exams.course_id
    AND r.state='ready' AND r.sha256=past_exams.sha256 AND past_exams.page<=r.page_count
) AS available`;

export const pastExams = new Hono<Environment>();

function decodeExam(row: ExamRow) {
  return pastExam.parse({ ...row, archived: row.archived === 1, available: row.available === 1 });
}

pastExams.get("/exams", async (c) => {
  const course = pastExamCourse.parse(c.req.query("course_id"));
  const user = c.get("user");
  const db = c.env.DB;
  const owned = await db.prepare("SELECT id FROM courses WHERE id=? AND user_id=?").bind(course, user).first();
  if (!owned) return c.json({ error: "Course not found." }, 404);
  const { results } = await db.prepare(
    `SELECT ${examFields},${availability} FROM past_exams WHERE user_id=? AND course_id=?
     ORDER BY archived,sitting_day DESC,created_at DESC,id LIMIT ?`,
  ).bind(user, course, pastExamLimit).all<ExamRow>();
  return c.json<PastExamIndex>({ exams: results.map(decodeExam) });
});

pastExams.post("/exams", async (c) => {
  const input = pastExamImport.parse(await c.req.json());
  const user = c.get("user");
  const db = c.env.DB;
  const time = new Date().toISOString();
  // Read canonical source metadata and enforce uniqueness and capacity within the same write.
  const row = await db.prepare(
    `INSERT INTO past_exams(id,user_id,course_id,document_id,revision_id,page,source_name,source_url,
       sha256,title,sitting_day,provenance_note,created_at,updated_at)
     SELECT ?1,r.user_id,r.course_id,r.document_id,r.id,?2,r.name,r.source_url,r.sha256,?3,?4,?5,?6,?6
     FROM library_revisions r
     WHERE r.user_id=?7 AND r.course_id=?8 AND r.id=?9 AND r.state='ready' AND ?2<=r.page_count
       AND (SELECT COUNT(*) FROM past_exams WHERE user_id=?7) < ?10
     ON CONFLICT(user_id,course_id,revision_id) DO NOTHING RETURNING ${examFields},1 AS available`,
  ).bind(crypto.randomUUID(), input.page, input.title, input.sitting_day, input.provenance_note, time,
    user, input.course_id, input.revision_id, pastExamLimit).first<ExamRow>();
  if (row) return c.json(decodeExam(row), 201);

  const revision = await db.prepare(
    "SELECT page_count FROM library_revisions WHERE user_id=? AND course_id=? AND id=? AND state='ready'",
  ).bind(user, input.course_id, input.revision_id).first<{ page_count: number }>();
  if (revision && input.page > revision.page_count)
    return c.json({ error: "The starting page is outside the original PDF." }, 400);
  const duplicate = await db.prepare(
    "SELECT id FROM past_exams WHERE user_id=? AND course_id=? AND revision_id=?",
  ).bind(user, input.course_id, input.revision_id).first();
  if (duplicate) return c.json({ error: "This revision is already in the past exam index." }, 409);
  if (!revision) return c.json({ error: "Original PDF revision not found." }, 404);
  return c.json({ error: "Past exam limit reached." }, 409);
});

pastExams.patch("/exams/:id", async (c) => {
  const id = idInput.parse(c.req.param("id"));
  const input = pastExamEdit.parse(await c.req.json());
  const user = c.get("user");
  const db = c.env.DB;
  const row = await db.prepare(
    `UPDATE past_exams SET title=?,sitting_day=?,provenance_note=?,archived=?,version=version+1,updated_at=?
     WHERE id=? AND user_id=? AND version=? RETURNING ${examFields},${availability}`,
  ).bind(input.title, input.sitting_day, input.provenance_note, Number(input.archived), new Date().toISOString(),
    id, user, input.expected_version).first<ExamRow>();
  if (row) return c.json(decodeExam(row));
  const owned = await db.prepare("SELECT id FROM past_exams WHERE id=? AND user_id=?").bind(id, user).first();
  if (!owned) return c.json({ error: "Past exam not found." }, 404);
  return c.json({ error: "Past exam has changed." }, 409);
});
