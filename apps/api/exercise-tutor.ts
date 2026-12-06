import { Hono } from "hono";
import { exerciseGuidanceInput } from "../../packages/core/exercise-guidance";
import { exerciseMatchInput, type ExerciseEvidence, type ExerciseMatchResult } from "../../packages/core/exercise-tutor";
import { OllamaCloudStatusError } from "../../packages/core/local-ollama";
import { normalizeSearch } from "../../packages/core/search";
import { guideExercise } from "./exercise-guidance";
import { listLibraryTextSources, readLibraryTextSources, type LibraryTextSource } from "./library-text-sources";
import { tutorConversations, type TutorEnv } from "./tutor-conversations";

type Environment = TutorEnv;
const maxEvidence = 6;
const maxMatchBytes = 6_000_000;
const excerptLength = 720;
const genericTerms = new Set((
  "about after apply answer argue based before calculate compare consider demonstrate derive describe determine each " +
  "explain exercise find from given have into using prove show solve state that their them then this " +
  "under what when where which will with would your " +
  "aber alle aufgabe beantworte berechne bestimmen beschreibe beweise bitte dass dem den der des die durch " +
  "eine einem einer erklare gibt habe ihre ist kann konnen losung nach oder oben sage sind " +
  "und unter vom von warum welche welchen wenn wird wieder zeige zum zur " +
  "ban bang chung cho cong cua cung dang day giai hay hoac hoi lam lieu mot nao neu nhung phan " +
  "sach sau theo tinh trinh tren trong truoc vay viet voi xem"
).split(/\s+/));

function exerciseTerms(exercise: string) {
  const words = normalizeSearch(exercise).match(/\p{L}[\p{L}\p{N}]{2,99}/gu) ?? [];
  return [...new Set(words)].filter((word) => !genericTerms.has(word)).slice(0, 24);
}

function bestExcerpt(text: string, terms: Set<string>) {
  let bestStart = 0;
  let bestCount = 0;
  const lastSeen = new Map<string, number>();
  for (const word of text.matchAll(/[\p{L}\p{M}\p{N}]+/gu)) {
    const key = normalizeSearch(word[0]);
    if (!terms.has(key)) continue;
    lastSeen.set(key, word.index);
    let start = word.index;
    let count = 0;
    for (const offset of lastSeen.values()) {
      if (word.index - offset > 580) continue;
      start = Math.min(start, offset);
      count++;
    }
    if (count > bestCount) {
      bestCount = count;
      bestStart = start;
    }
    if (bestCount === terms.size) break;
  }
  if (!bestCount) return null;
  const offset = Math.max(0, Math.min(bestStart - 45, text.length - excerptLength));
  const quote = text.slice(offset, offset + excerptLength).replace(/^[\uDC00-\uDFFF]|[\uD800-\uDBFF]$/g, "").trim();
  const matched = new Set(normalizeSearch(quote).match(/[\p{L}\p{N}]+/gu) ?? []);
  const matched_terms = [...terms].filter((term) => matched.has(term));
  return matched_terms.length ? { quote, matched_terms } : null;
}

function currentSources(sources: LibraryTextSource[]) {
  const latest = new Map<string, LibraryTextSource>();
  for (const source of sources) {
    if (!source.revision_id) continue;
    const previous = latest.get(source.document_id);
    if (!previous || source.created_at > previous.created_at ||
        (source.created_at === previous.created_at && source.revision_id > (previous.revision_id ?? "")))
      latest.set(source.document_id, source);
  }
  return sources.filter((source) => !source.revision_id || latest.get(source.document_id) === source);
}

export async function matchExerciseEvidence(
  db: D1Database, user: string, course: string, exercise: string, signal: AbortSignal,
): Promise<ExerciseMatchResult> {
  const terms = new Set(exerciseTerms(exercise));
  const evidence: ExerciseEvidence[] = [];
  if (!terms.size) return { status: "unsupported", evidence, partial: false };

  const sources = currentSources(await listLibraryTextSources(db, user, course));
  let remaining = maxMatchBytes;
  let partial = false;
  const bounded = sources.filter(({ bytes, partial: incomplete }) => {
    if (incomplete || bytes === null || bytes <= 2 || bytes > remaining) partial = true;
    if (bytes === null || bytes <= 2 || bytes > remaining) return false;
    remaining -= bytes;
    return true;
  });
  for await (const { source, pages, partial: incomplete } of readLibraryTextSources(db, user, course, bounded)) {
    signal.throwIfAborted();
    partial ||= incomplete;
    for (const [position, page] of pages.entries()) {
      const hit = bestExcerpt(page.text, terms);
      if (!hit) continue;
      const insert = evidence.findIndex((previous) => previous.matched_terms.length < hit.matched_terms.length);
      evidence.splice(insert === -1 ? evidence.length : insert, 0, {
        document_id: source.document_id, revision_id: source.revision_id, name: source.name,
        page: page.page, saved_index: source.revision_id ? null : position + 1,
        ...(page.ocr ? { ocr: true } : {}), ...hit,
      });
      if (evidence.length > maxEvidence) evidence.pop();
    }
  }

  const primary = evidence[0]?.matched_terms.length;
  const ambiguous = primary !== undefined && ((primary === 1 && terms.size > 1) ||
    evidence[1]?.matched_terms.length === primary);
  return { status: primary === undefined ? "unsupported" : ambiguous ? "ambiguous" : "matched", evidence, partial };
}

export const exerciseTutor = new Hono<Environment>();
exerciseTutor.route("/conversations", tutorConversations);

function ownsCourse(db: D1Database, user: string, course: string) {
  return db.prepare("SELECT id FROM courses WHERE id=? AND user_id=?").bind(course, user).first();
}

exerciseTutor.post("/match", async (c) => {
  const { course_id, exercise } = exerciseMatchInput.parse(await c.req.json());
  const user = c.get("user");
  if (!(await ownsCourse(c.env.DB, user, course_id)))
    return c.json({ error: "Course not found." }, 404);
  const result = await matchExerciseEvidence(c.env.DB, user, course_id, exercise, c.req.raw.signal);
  return c.json(result);
});

exerciseTutor.post("/guide", async (c) => {
  const input = exerciseGuidanceInput.parse(await c.req.json());
  const { course_id, exercise, source: selected } = input;
  const user = c.get("user");
  if (!(await ownsCourse(c.env.DB, user, course_id)))
    return c.json({ error: "Course not found." }, 404);

  const signal = c.req.raw.signal;
  const { evidence } = await matchExerciseEvidence(c.env.DB, user, course_id, exercise, signal);
  const source = evidence.find((current) =>
    current.document_id === selected.document_id &&
    current.revision_id === selected.revision_id &&
    current.page === selected.page &&
    current.saved_index === selected.saved_index &&
    current.quote === selected.quote,
  );
  if (!source)
    return c.json({ error: "The selected exercise source has changed. Match the exercise again." }, 409);

  const model = c.env.LOCAL_AI_MODEL?.trim();
  const unavailable = { error: "The local AI is unavailable." };
  if (!model) return c.json(unavailable, 503);
  try {
    return c.json(await guideExercise(model, input, source, signal));
  } catch (error) {
    if (error instanceof OllamaCloudStatusError)
      return c.json({ error: error.message }, 503);
    if (error instanceof TypeError ||
      (error instanceof Error && (error.message === "Local AI unavailable" ||
        error.name === "TimeoutError" || error.name === "AbortError")))
      return c.json(unavailable, 503);
    return c.json({ error: "The exercise guidance could not be verified against the selected evidence." }, 502);
  }
});
