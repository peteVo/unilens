import { Hono } from "hono";
import { z } from "zod";
import { berlinDay } from "../../packages/core/index";
import { libraryPageEvidence, type LibraryPageEvidence } from "../../packages/core/library-evidence";
import { availableMaterial } from "../../packages/core/materials";
import {
  studyArchiveInput,
  studyCard,
  studyCardLimit,
  studyCourseId,
  studyCreateInput,
  studyEditInput,
  studyReviewEvent,
  studyReviewInput,
  type StudyCard,
  type StudyHistory,
  type StudyReviewInput,
  type StudyReviewResult,
  type StudyWorkspace,
} from "../../packages/core/study";
import {
  ankiMaxImportBytes,
  exportStudyCardsToAnkiTsv,
  parseAnkiTsv,
} from "../../packages/core/study-anki";
import {
  studyReviewSchedule,
  studyReviewScheduleAdaptive,
  type StudyOutcome,
} from "../../packages/core/study-schedule";
import {
  buildStudyStudioMessages,
  studyContentFingerprint,
  studyGenerateInput,
  studyPromptFingerprint,
  studyStudioFormatSchema,
  validateStudyDrafts,
  type StudySourceExcerpt,
} from "../../packages/core/study-studio";
import { courseAnswerFailure } from "./course-stream";
import { createLocalOllamaProvider, type GroundedProvider } from "./grounded-provider";

type Environment = {
  Bindings: { DB: D1Database; LOCAL_AI_MODEL?: string; STUDY_PROVIDER?: GroundedProvider };
  Variables: { user: string };
};
type CardRow = Omit<StudyCard, "source" | "content" | "archived"> & {
  source: string;
  content: string;
  archived: number;
};
type EvidenceRow = { name: string; text: string | null; ocr: number | null };
const idInput = z.string().uuid();
const cardFields = "id,course_id,source,content,box,due_day,version,created_at,updated_at,archived";
const reviewFields = "id,card_id,expected_version,outcome,choice,reviewed_at,review_day,due_day,box,interval_days";
const savedReview = studyReviewEvent.extend({ expected_version: z.number().int().positive() });
type SavedReview = z.infer<typeof savedReview>;

export const study = new Hono<Environment>();

function decodeCard(row: CardRow) {
  return studyCard.parse({
    ...row, source: JSON.parse(row.source), content: JSON.parse(row.content), archived: row.archived === 1,
  });
}

async function findCard(db: D1Database, user: string, id: string) {
  const row = await db.prepare(`SELECT ${cardFields} FROM study_cards WHERE id=? AND user_id=?`)
    .bind(id, user).first<CardRow>();
  return row ? decodeCard(row) : null;
}

function ownedCourse(db: D1Database, user: string, course: string) {
  return db.prepare("SELECT id FROM courses WHERE id=? AND user_id=?").bind(course, user).first();
}

function sameEvidence(left: LibraryPageEvidence, right: LibraryPageEvidence) {
  return left.document_id === right.document_id && left.revision_id === right.revision_id &&
    left.page === right.page && left.saved_index === right.saved_index && left.quote === right.quote;
}

async function readEvidence(db: D1Database, user: string, course: string, evidence: LibraryPageEvidence) {
  const { document_id, revision_id, page, saved_index, quote } = evidence;
  let row: EvidenceRow | null;
  if (revision_id !== null) {
    row = await db.prepare(
      `SELECT r.name,json_extract(p.value,'$.text') AS text,NULL AS ocr
       FROM library_revisions r JOIN library_revision_text t ON t.revision_id=r.id JOIN json_each(t.pages) p
       WHERE r.id=?1 AND r.document_id=?2 AND r.user_id=?3 AND r.course_id=?4 AND r.state='ready'
         AND ?5 BETWEEN 1 AND r.page_count AND json_extract(p.value,'$.page')=?5`,
    ).bind(revision_id, document_id, user, course, page).first<EvidenceRow>();
  } else {
    if (saved_index === null) return null;
    row = await db.prepare(
      `SELECT name,json_extract(pages,?1||'.text') AS text,json_extract(pages,?1||'.ocr') AS ocr
       FROM materials WHERE id=?2 AND user_id=?3 AND course_id=?4 AND ${availableMaterial}
         AND json_type(pages,?1)='object' AND json_extract(pages,?1||'.page') IS ?5`,
    ).bind(`$[${saved_index - 1}]`, document_id, user, course, page).first<EvidenceRow>();
  }
  if (!row?.text || !quote.trim() || !row.text.includes(quote)) return null;
  return { document_id, revision_id, page, saved_index, quote, name: row.name, ...(row.ocr === 1 && { ocr: true as const }) };
}

study.get("/", async (c) => {
  const course = studyCourseId.parse(c.req.query("course_id"));
  const user = c.get("user");
  const db = c.env.DB;
  if (!(await ownedCourse(db, user, course))) return c.json({ error: "Course not found." }, 404);
  const { results } = await db.prepare(
    `SELECT ${cardFields} FROM study_cards WHERE user_id=? AND course_id=?
     ORDER BY archived,due_day,id LIMIT ?`,
  ).bind(user, course, studyCardLimit).all<CardRow>();
  return c.json<StudyWorkspace>({ today: berlinDay(new Date()), cards: results.map(decodeCard) });
});

study.post("/cards", async (c) => {
  const input = studyCreateInput.parse(await c.req.json());
  const user = c.get("user");
  const db = c.env.DB;
  if (!(await ownedCourse(db, user, input.course_id))) return c.json({ error: "Course not found." }, 404);
  const source = await readEvidence(db, user, input.course_id, input.source);
  if (!source) return c.json({ error: "The study source is unavailable or has changed." }, 409);

  const now = new Date();
  const time = now.toISOString();
  const row = await db.prepare(
    `INSERT INTO study_cards(id,user_id,course_id,source,content,due_day,created_at,updated_at)
     SELECT ?1,?2,?3,?4,?5,?6,?7,?7 WHERE EXISTS (SELECT id FROM courses WHERE id=?3 AND user_id=?2)
       AND (SELECT COUNT(*) FROM study_cards WHERE user_id=?2) < ?8
     RETURNING ${cardFields}`,
  ).bind(crypto.randomUUID(), user, input.course_id, JSON.stringify(source), JSON.stringify(input.content),
    berlinDay(now), time, studyCardLimit).first<CardRow>();
  if (!row) {
    if (!(await ownedCourse(db, user, input.course_id))) return c.json({ error: "Course not found." }, 404);
    return c.json({ error: "Study card limit reached." }, 409);
  }
  return c.json(decodeCard(row), 201);
});

study.patch("/cards/:id", async (c) => {
  const id = idInput.parse(c.req.param("id"));
  const input = studyEditInput.parse(await c.req.json());
  const user = c.get("user");
  const db = c.env.DB;
  const current = await findCard(db, user, id);
  if (!current) return c.json({ error: "Study card not found." }, 404);
  if (current.version !== input.expected_version) return c.json({ error: "Study card has changed." }, 409);
  const verified = await readEvidence(db, user, current.course_id, input.source);
  const source = verified ?? (sameEvidence(current.source, input.source) ? current.source : null);
  if (!source) return c.json({ error: "The study source is unavailable or has changed." }, 409);

  const contentChanged = JSON.stringify({ ...input.content, topic: "" }) !==
    JSON.stringify({ ...current.content, topic: "" });
  const now = new Date();
  const row = await db.prepare(
    `UPDATE study_cards SET source=?1,content=?2,version=version+1,updated_at=?3,
       content_version=CASE WHEN ?4 THEN version+1 ELSE content_version END,
       box=CASE WHEN ?4 THEN 0 ELSE box END,due_day=CASE WHEN ?4 THEN ?5 ELSE due_day END
     WHERE id=?6 AND user_id=?7 AND version=?8 RETURNING ${cardFields}`,
  ).bind(JSON.stringify(source), JSON.stringify(input.content), now.toISOString(), Number(contentChanged), berlinDay(now),
    id, user, input.expected_version).first<CardRow>();
  if (!row) return c.json({ error: "Study card has changed." }, 409);
  return c.json(decodeCard(row));
});

study.post("/cards/:id/archive", async (c) => {
  const id = idInput.parse(c.req.param("id"));
  const input = studyArchiveInput.parse(await c.req.json());
  const user = c.get("user");
  const db = c.env.DB;
  const row = await db.prepare(
    `UPDATE study_cards SET archived=?,version=version+1,updated_at=?
     WHERE id=? AND user_id=? AND version=? RETURNING ${cardFields}`,
  ).bind(Number(input.archived), new Date().toISOString(), id, user, input.expected_version).first<CardRow>();
  if (!row) {
    if (!(await findCard(db, user, id))) return c.json({ error: "Study card not found." }, 404);
    return c.json({ error: "Study card has changed." }, 409);
  }
  return c.json(decodeCard(row));
});

study.get("/cards/:id/reviews", async (c) => {
  const id = idInput.parse(c.req.param("id"));
  const user = c.get("user");
  const db = c.env.DB;
  if (!(await findCard(db, user, id))) return c.json({ error: "Study card not found." }, 404);
  const { results } = await db.prepare(
    `SELECT ${reviewFields} FROM study_reviews WHERE card_id=? AND user_id=?
     ORDER BY reviewed_at DESC,expected_version DESC,id DESC LIMIT 50`,
  ).bind(id, user).all<SavedReview>();
  return c.json<StudyHistory>({ reviews: results.map((event) => studyReviewEvent.parse(event)) });
});

function findReview(db: D1Database, user: string, id: string) {
  return db.prepare(`SELECT ${reviewFields} FROM study_reviews WHERE id=? AND user_id=?`)
    .bind(id, user).first<SavedReview>();
}

function matchesReview(review: SavedReview, cardId: string, input: StudyReviewInput) {
  return review.card_id === cardId && review.expected_version === input.expected_version &&
    (input.response.kind === "quiz" ? review.choice === input.response.choice
      : review.choice === null && review.outcome === input.response.outcome);
}

study.post("/cards/:id/reviews", async (c) => {
  const id = idInput.parse(c.req.param("id"));
  const input = studyReviewInput.parse(await c.req.json());
  const user = c.get("user");
  const db = c.env.DB;
  const current = await findCard(db, user, id);
  if (!current) return c.json({ error: "Study card not found." }, 404);

  let saved = await findReview(db, user, input.id);
  if (!saved) {
    const now = new Date();
    const today = berlinDay(now);
    if (current.archived || current.due_day > today || current.version !== input.expected_version)
      return c.json({ error: "Study card has changed or is not due." }, 409);

    const { response } = input;
    let outcome: StudyOutcome;
    let choice: number | null = null;
    let schedule: ReturnType<typeof studyReviewSchedule>;
    if (response.kind === "flashcard" && current.content.kind === "flashcard") {
      outcome = response.grade
        ? (response.grade === "again" ? "again" : "remembered")
        : response.outcome;
      if (response.grade) {
        const recent = await db.prepare(
          `SELECT outcome FROM study_reviews
           WHERE card_id=?1 AND user_id=?2
             AND expected_version >= (SELECT content_version FROM study_cards WHERE id=?1 AND user_id=?2)
           ORDER BY reviewed_at DESC, expected_version DESC, id DESC LIMIT 5`,
        ).bind(id, user).all<{ outcome: StudyOutcome }>();
        const recentLapses = recent.results.filter((row) => row.outcome === "again").length;
        schedule = studyReviewScheduleAdaptive(current.box, response.grade, now, recentLapses);
      } else {
        schedule = studyReviewSchedule(current.box, outcome, now);
      }
    } else if (response.kind === "quiz" && current.content.kind === "quiz" && response.choice < current.content.choices.length) {
      choice = response.choice;
      outcome = choice === current.content.correct_choice ? "remembered" : "again";
      schedule = studyReviewSchedule(current.box, outcome, now);
    } else return c.json({ error: "The review response does not match the card." }, 400);

    saved = await db.prepare(
      `INSERT INTO study_reviews(id,card_id,user_id,course_id,expected_version,outcome,choice,reviewed_at,
         review_day,due_day,box,interval_days)
       SELECT ?1,id,user_id,course_id,version,?2,?3,?4,?5,?6,?7,?8
       FROM study_cards WHERE id=?9 AND user_id=?10 AND version=?11 AND archived=0 AND due_day<=?5
       ON CONFLICT(id,user_id) DO NOTHING RETURNING ${reviewFields}`,
    ).bind(input.id, outcome, choice, now.toISOString(), schedule.review_day, schedule.due_day,
      schedule.box, schedule.interval_days, id, user, input.expected_version).first<SavedReview>();
    saved ??= await findReview(db, user, input.id);
  }
  if (!saved || !matchesReview(saved, id, input))
    return c.json({ error: "Study card has changed or the review ID is already in use." }, 409);
  const card = await findCard(db, user, id);
  if (!card) return c.json({ error: "Study card not found." }, 404);
  return c.json<StudyReviewResult>({ card, review: studyReviewEvent.parse(saved) });
});

async function collectStudyExcerpts(
  db: D1Database,
  user: string,
  courseId: string,
  sources: z.infer<typeof studyGenerateInput>["sources"],
) {
  const excerpts: StudySourceExcerpt[] = [];
  let totalChars = 0;
  const maxExcerpts = 16;
  const maxTotalChars = 16_000;

  for (const source of sources) {
    if (excerpts.length >= maxExcerpts || totalChars >= maxTotalChars) break;
    const pageFilter = source.pages ? new Set(source.pages) : null;
    if (source.kind === "revision") {
      const row = await db.prepare(
        `SELECT r.name,r.page_count,t.pages
         FROM library_revisions r JOIN library_revision_text t ON t.revision_id=r.id
         WHERE r.id=?1 AND r.document_id=?2 AND r.user_id=?3 AND r.course_id=?4 AND r.state='ready'`,
      ).bind(source.revision_id, source.document_id, user, courseId)
        .first<{ name: string; page_count: number; pages: string }>();
      if (!row) continue;
      const pages = JSON.parse(row.pages) as { page: number; text: string }[];
      for (const page of pages) {
        if (excerpts.length >= maxExcerpts || totalChars >= maxTotalChars) break;
        if (page.page < 1 || page.page > row.page_count) continue;
        if (pageFilter && !pageFilter.has(page.page)) continue;
        const text = page.text.trim().slice(0, 1500);
        if (!text) continue;
        totalChars += text.length;
        excerpts.push({
          id: `e${excerpts.length + 1}`,
          evidence: {
            document_id: source.document_id,
            revision_id: source.revision_id,
            name: row.name,
            page: page.page,
            saved_index: null,
          },
          text,
        });
      }
    } else {
      const row = await db.prepare(
        `SELECT name,pages FROM materials WHERE id=?1 AND user_id=?2 AND course_id=?3 AND ${availableMaterial}`,
      ).bind(source.document_id, user, courseId).first<{ name: string; pages: string }>();
      if (!row) continue;
      const pages = JSON.parse(row.pages) as { page: number | null; text: string; ocr?: boolean }[];
      for (let i = 0; i < pages.length; i++) {
        if (excerpts.length >= maxExcerpts || totalChars >= maxTotalChars) break;
        const entry = pages[i];
        if (pageFilter && (entry.page === null || !pageFilter.has(entry.page))) continue;
        const text = entry.text.trim().slice(0, 1500);
        if (!text) continue;
        totalChars += text.length;
        excerpts.push({
          id: `e${excerpts.length + 1}`,
          evidence: {
            document_id: source.document_id,
            revision_id: null,
            name: row.name,
            page: entry.page,
            saved_index: i + 1,
            ...(entry.ocr ? { ocr: true as const } : {}),
          },
          text,
        });
      }
    }
  }
  return excerpts;
}

study.post("/generate", async (c) => {
  const input = studyGenerateInput.parse(await c.req.json());
  const user = c.get("user");
  const db = c.env.DB;
  if (!(await ownedCourse(db, user, input.course_id)))
    return c.json({ error: "Course not found." }, 404);
  const provider = c.env.STUDY_PROVIDER ??
    (c.env.LOCAL_AI_MODEL ? createLocalOllamaProvider(c.env.LOCAL_AI_MODEL) : null);
  if (!provider)
    return c.json({ error: "Local AI is not ready. Configure a local model in Settings." }, 503);

  const excerpts = await collectStudyExcerpts(db, user, input.course_id, input.sources);
  if (!excerpts.length)
    return c.json({ error: "No readable indexed pages were found in the selected sources." }, 404);

  const existingRows = await db.prepare(
    "SELECT content FROM study_cards WHERE user_id=? AND course_id=? AND archived=0",
  ).bind(user, input.course_id).all<{ content: string }>();
  const existingFingerprints = new Set<string>();
  for (const row of existingRows.results) {
    try {
      existingFingerprints.add(studyContentFingerprint(JSON.parse(row.content)));
    } catch {
      /* ignore malformed legacy row */
    }
  }

  let raw: string;
  try {
    raw = await provider.complete({
      messages: buildStudyStudioMessages(excerpts, input.kinds, input.language, input.max_items),
      format: studyStudioFormatSchema,
    }, c.req.raw.signal);
  } catch (error) {
    if (c.req.raw.signal.aborted) throw error;
    const failure = courseAnswerFailure(error);
    return c.json({ error: failure.error }, failure.status);
  }

  try {
    const result = validateStudyDrafts(raw, excerpts, input.kinds, existingFingerprints, input.max_items);
    return c.json(result);
  } catch {
    return c.json({ error: "Local AI returned an invalid study draft format." }, 502);
  }
});

study.get("/anki/export", async (c) => {
  const course = studyCourseId.parse(c.req.query("course_id"));
  const user = c.get("user");
  const db = c.env.DB;
  if (!(await ownedCourse(db, user, course))) return c.json({ error: "Course not found." }, 404);
  const { results } = await db.prepare(
    `SELECT ${cardFields} FROM study_cards WHERE user_id=? AND course_id=? AND archived=0
     ORDER BY due_day,id LIMIT ?`,
  ).bind(user, course, studyCardLimit).all<CardRow>();
  const tsv = exportStudyCardsToAnkiTsv(results.map(decodeCard));
  return c.body(tsv, 200, {
    "Content-Type": "text/tab-separated-values; charset=utf-8",
    "Content-Disposition": 'attachment; filename="unilens-study.txt"',
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
});

const ankiImportInput = z.object({
  course_id: studyCourseId,
  tsv: z.string().min(1).max(ankiMaxImportBytes),
  default_source: libraryPageEvidence,
  fallback_topic: z.string().trim().min(1).max(80).default("Imported"),
  dry_run: z.boolean().default(true),
});

study.post("/anki/import", async (c) => {
  const input = ankiImportInput.parse(await c.req.json());
  const user = c.get("user");
  const db = c.env.DB;
  if (!(await ownedCourse(db, user, input.course_id)))
    return c.json({ error: "Course not found." }, 404);
  const verifiedSource = await readEvidence(db, user, input.course_id, input.default_source);
  if (!verifiedSource)
    return c.json({ error: "The study source is unavailable or has changed." }, 409);

  let parsed;
  try {
    parsed = parseAnkiTsv(input.tsv, { fallbackTopic: input.fallback_topic });
  } catch (error) {
    return c.json({ error: error instanceof Error ? error.message : "Invalid Anki TSV." }, 400);
  }

  const existingRows = await db.prepare(
    "SELECT content FROM study_cards WHERE user_id=? AND course_id=? AND archived=0",
  ).bind(user, input.course_id).all<{ content: string }>();
  const seenPrompts = new Set<string>();
  for (const row of existingRows.results) {
    try {
      const parsedCard = JSON.parse(row.content) as StudyCard["content"];
      seenPrompts.add(studyPromptFingerprint(parsedCard.topic, parsedCard.prompt));
    } catch {
      /* ignore */
    }
  }

  const candidates: { topic: string; prompt: string; answer: string }[] = [];
  let skipped_duplicates = 0;
  for (const row of parsed.rows) {
    // Dedupe by normalized (topic, prompt) so exported quizzes do not re-import as duplicate flashcards.
    const fp = studyPromptFingerprint(row.topic, row.prompt);
    if (seenPrompts.has(fp)) {
      skipped_duplicates++;
      continue;
    }
    seenPrompts.add(fp);
    candidates.push({ topic: row.topic, prompt: row.prompt, answer: row.answer });
  }

  if (input.dry_run) {
    const existingCount = Number(
      (await db.prepare("SELECT COUNT(*) AS n FROM study_cards WHERE user_id=?").bind(user).first<{ n: number }>())?.n ?? 0,
    );
    const remaining = Math.max(0, studyCardLimit - existingCount);
    const eligible = candidates.slice(0, remaining);
    return c.json({
      dry_run: true,
      preview: eligible.map((item) => ({
        source: verifiedSource,
        content: { kind: "flashcard" as const, ...item },
      })),
      imported: 0,
      skipped_duplicates,
      skipped_limit: Math.max(0, candidates.length - eligible.length),
      invalid_rows: parsed.invalidRows,
    });
  }

  const now = new Date();
  const time = now.toISOString();
  const today = berlinDay(now);
  const savedCards: StudyCard[] = [];
  let skipped_limit = 0;
  for (const item of candidates) {
    const content = { kind: "flashcard" as const, ...item };
    const row = await db.prepare(
      `INSERT INTO study_cards(id,user_id,course_id,source,content,due_day,created_at,updated_at)
       SELECT ?1,?2,?3,?4,?5,?6,?7,?7 WHERE EXISTS (SELECT id FROM courses WHERE id=?3 AND user_id=?2)
         AND (SELECT COUNT(*) FROM study_cards WHERE user_id=?2) < ?8
       RETURNING ${cardFields}`,
    ).bind(
      crypto.randomUUID(), user, input.course_id, JSON.stringify(verifiedSource),
      JSON.stringify(content), today, time, studyCardLimit,
    ).first<CardRow>();
    if (!row) {
      if (!(await ownedCourse(db, user, input.course_id)))
        return c.json({ error: "Course not found." }, 404);
      skipped_limit++;
      continue;
    }
    savedCards.push(decodeCard(row));
  }

  return c.json({
    dry_run: false,
    cards: savedCards,
    imported: savedCards.length,
    skipped_duplicates,
    skipped_limit,
    invalid_rows: parsed.invalidRows,
  }, savedCards.length ? 201 : 200);
});
