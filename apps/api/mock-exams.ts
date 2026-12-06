import { Hono } from "hono";
import {
  gradeMockExam,
  mockExamBuildInput,
  mockExamBuildResult,
  mockExamQuestion,
  mockExamResult,
  mockExamSubmission,
  mockQuestionSnapshot,
  type MockExamQuestion,
} from "../../packages/core/mock-exams";
import { examPrepRoutes, type ExamPrepEnv } from "./exam-prep";
type Environment = ExamPrepEnv;
type CardRow = { id: string; version: number; source: string; content: string };
const fields = "id,version,source,content";

export const mockExams = new Hono<Environment>();
mockExams.route("/", examPrepRoutes);

function decode(row: CardRow) {
  return {
    id: row.id,
    version: row.version,
    source: JSON.parse(row.source),
    content: JSON.parse(row.content) as { kind: string; topic: string; prompt: string; choices: string[] },
  };
}

async function ownedCourse(db: D1Database, user: string, course: string) {
  return db.prepare("SELECT id FROM courses WHERE id=? AND user_id=?").bind(course, user).first();
}

async function quizCards(db: D1Database, user: string, course: string, ids: string[]) {
  const unique = [...new Set(ids)];
  if (!unique.length) return new Map<string, CardRow>();
  const placeholders = unique.map(() => "?").join(",");
  const { results } = await db.prepare(
    `SELECT ${fields} FROM study_cards
     WHERE user_id=? AND course_id=? AND archived=0 AND id IN (${placeholders})`,
  ).bind(user, course, ...unique).all<CardRow>();
  return new Map(results.map((row) => [row.id, row]));
}

function buildQuestion(row: CardRow, points: number): MockExamQuestion {
  const card = decode(row);
  if (card.content.kind !== "quiz") throw new Error("Only quiz cards can be used in a mock exam.");
  return mockExamQuestion.parse({
    card_id: row.id,
    version: row.version,
    points,
    topic: card.content.topic,
    prompt: card.content.prompt,
    choices: card.content.choices,
    source: card.source,
  });
}

mockExams.post("/mock", async (c) => {
  const input = mockExamBuildInput.parse(await c.req.json());
  const user = c.get("user");
  const db = c.env.DB;
  if (!(await ownedCourse(db, user, input.course_id))) return c.json({ error: "Course not found." }, 404);
  const cards = await quizCards(db, user, input.course_id, input.questions.map(({ card_id }) => card_id));
  if (cards.size !== input.questions.length)
    return c.json({ error: "Some quiz cards are unavailable. Reload Study and try again." }, 409);
  try {
    const questions = input.questions.map(({ card_id, points }) => buildQuestion(cards.get(card_id)!, points));
    return c.json(mockExamBuildResult.parse({ questions }));
  } catch (error) {
    if (error instanceof Error && error.message === "Only quiz cards can be used in a mock exam.")
      return c.json({ error: error.message }, 400);
    throw error;
  }
});

mockExams.post("/mock/grade", async (c) => {
  const input = mockExamSubmission.parse(await c.req.json());
  const user = c.get("user");
  const db = c.env.DB;
  if (!(await ownedCourse(db, user, input.course_id))) return c.json({ error: "Course not found." }, 404);
  const cards = await quizCards(db, user, input.course_id, input.questions.map(({ card_id }) => card_id));
  if (cards.size !== input.questions.length)
    return c.json({ error: "This mock exam changed. Build a new mock exam and try again." }, 409);
  if (input.answers.some((choice, index) => choice !== null && choice >= input.questions[index].choices.length))
    return c.json({ error: "The selected answer is not an available choice." }, 400);

  const snapshots = [];
  for (const question of input.questions) {
    const row = cards.get(question.card_id)!;
    const card = decode(row);
    if (row.version !== question.version) {
      return c.json({ error: "This mock exam changed. Build a new mock exam and try again." }, 409);
    }
    if (card.content.kind !== "quiz" ||
      card.content.topic !== question.topic ||
      card.content.prompt !== question.prompt ||
      card.content.choices.length !== question.choices.length ||
      card.content.choices.some((choice, index) => choice !== question.choices[index])) {
      return c.json({ error: "This mock exam changed. Build a new mock exam and try again." }, 409);
    }
    snapshots.push(mockQuestionSnapshot.parse({
      ...card.content,
      card_id: row.id,
      points: question.points,
      source: card.source,
    }));
  }
  return c.json(mockExamResult.parse(gradeMockExam(snapshots, input.answers)));
});
