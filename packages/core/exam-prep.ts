import { z } from "zod";
import { libraryPageEvidence, type LibraryPageEvidence } from "./library-evidence";
import { normalizeSearch } from "./search";
import { shiftStudyDay } from "./study-schedule";
import type { TopicMastery } from "./study-mastery";
import type { TopicRubric } from "./mock-exams";

export const examPrepLanguage = z.enum(["en", "de", "vi"]);
export type ExamPrepLanguage = z.infer<typeof examPrepLanguage>;

export const examPrepDisclaimer =
  "Generated from your saved past exams and module materials for study practice only. UniLens does not predict exam questions or guarantee grades.";

export const examCandidateQuestion = z.object({
  label: z.string().trim().min(1).max(80),
  topic: z.string().trim().min(1).max(80),
  prompt: z.string().trim().min(1).max(600),
  points: z.number().int().min(1).max(100).nullable(),
  source: libraryPageEvidence,
});
export type ExamCandidateQuestion = z.infer<typeof examCandidateQuestion>;

export const examExtractInput = z.object({
  language: examPrepLanguage.default("en"),
  use_ai: z.boolean().default(false),
});

export const examExtractResponse = z.object({
  exam_id: z.string().uuid(),
  title: z.string().min(1).max(160),
  topics: z.array(z.string().min(1).max(80)).max(30),
  candidates: z.array(examCandidateQuestion).max(30),
  partial: z.boolean(),
  used_ai: z.boolean(),
  disclaimer: z.string(),
});
export type ExamExtractResponse = z.infer<typeof examExtractResponse>;

export const mockDraftInput = z.object({
  course_id: z.string().min(1).max(100),
  language: examPrepLanguage.default("en"),
  exam_ids: z.array(z.string().uuid()).max(5).default([]),
  topics: z.array(z.string().trim().min(1).max(80)).max(8).default([]),
  max_items: z.number().int().min(1).max(8).default(4),
  include_written: z.boolean().default(true),
});
export type MockDraftInput = z.infer<typeof mockDraftInput>;

export const mockDraftMcq = z.object({
  kind: z.literal("mcq"),
  topic: z.string().trim().min(1).max(80),
  prompt: z.string().trim().min(1).max(500),
  choices: z.array(z.string().trim().min(1).max(200)).min(2).max(4),
  correct_choice: z.number().int().min(0).max(3),
  points: z.number().int().min(1).max(20),
  source: libraryPageEvidence,
}).refine((item) => item.correct_choice < item.choices.length);

export const mockDraftWritten = z.object({
  kind: z.literal("written"),
  topic: z.string().trim().min(1).max(80),
  prompt: z.string().trim().min(1).max(600),
  points: z.number().int().min(1).max(20),
  rubric: z.array(z.string().trim().min(1).max(240)).min(1).max(6),
  source: libraryPageEvidence,
});

export const mockDraftItem = z.discriminatedUnion("kind", [mockDraftMcq, mockDraftWritten]);
export type MockDraftItem = z.infer<typeof mockDraftItem>;

export const mockDraftResponse = z.object({
  drafts: z.array(mockDraftItem).max(8),
  dropped_unverified: z.number().int().min(0),
  disclaimer: z.string(),
});
export type MockDraftResponse = z.infer<typeof mockDraftResponse>;

export const writtenFeedbackInput = z.object({
  course_id: z.string().min(1).max(100),
  language: examPrepLanguage.default("en"),
  topic: z.string().trim().min(1).max(80),
  prompt: z.string().trim().min(1).max(600),
  rubric: z.array(z.string().trim().min(1).max(240)).min(1).max(6),
  student_answer: z.string().trim().min(1).max(3000),
});
export type WrittenFeedbackInput = z.infer<typeof writtenFeedbackInput>;

export const rubricCriterionResult = z.object({
  criterion: z.string().trim().min(1).max(240),
  status: z.enum(["met", "partial", "missing", "uncertain"]),
  note: z.string().trim().min(1).max(400),
});

export const writtenFeedbackCitation = z.object({
  document_id: z.string().min(1).max(120),
  revision_id: z.string().min(1).max(120).nullable(),
  name: z.string().trim().min(1).max(250),
  page: z.number().int().positive().max(2000).nullable(),
  saved_index: z.number().int().positive().max(2000).nullable(),
  quote: z.string().trim().min(1).max(720),
  ocr: z.literal(true).optional(),
});

export const writtenFeedbackResponse = z.object({
  supported: z.boolean(),
  summary: z.string().max(4000),
  criteria: z.array(rubricCriterionResult).max(6),
  citations: z.array(writtenFeedbackCitation).max(8),
  disclaimer: z.string(),
});
export type WrittenFeedbackResponse = z.infer<typeof writtenFeedbackResponse>;

export const readinessInput = z.object({
  course_id: z.string().min(1).max(100),
  start_day: z.iso.date(),
  target_day: z.iso.date(),
  mock_topics: z.array(z.object({
    topic: z.string().trim().min(1).max(80),
    earned: z.number().int().nonnegative(),
    possible: z.number().int().positive(),
  }).refine((t) => t.earned <= t.possible, { message: "Earned points cannot exceed possible points." })).max(30).default([]),
  exam_topics: z.array(z.string().trim().min(1).max(80)).max(30).default([]),
});

export const topicReadinessItem = z.object({
  topic: z.string().min(1).max(80),
  evidence_count: z.number().int().min(0),
  estimated_percent: z.number().int().min(0).max(100).nullable(),
  confidence_low: z.number().int().min(0).max(100).nullable(),
  confidence_high: z.number().int().min(0).max(100).nullable(),
  uncertainty: z.enum(["high", "medium", "low"]),
  reason: z.string().min(1).max(200),
});
export type TopicReadinessItem = z.infer<typeof topicReadinessItem>;

export const readinessSession = z.object({
  day: z.iso.date(),
  topic: z.string().min(1).max(80),
  uncertainty: z.enum(["high", "medium", "low"]),
  priority: z.enum(["gap", "uncertain", "review"]),
});

export const readinessResponse = z.object({
  topics: z.array(topicReadinessItem).max(60),
  sessions: z.array(readinessSession).max(14),
  remaining_topics: z.array(z.string().min(1).max(80)).max(60),
  disclaimer: z.string(),
});
export type ReadinessResponse = z.infer<typeof readinessResponse>;

const headingPattern =
  /^(?:Aufgabe|Task|Problem|Question|Exercise|Frage|Teilaufgabe|Câu)\s+(\d+[a-z]?)(?:\s*[:.\-–—]\s*(.*))?$/iu;
const pointsPattern = /(?:\(|\[)\s*(\d{1,3})\s*(?:Punkte|Pkt\.?|Points|Pts\.?|P\.|điểm)\s*(?:\)|\])/iu;

function cleanTopicLabel(raw: string, fallback: string) {
  const cleaned = raw
    .replace(pointsPattern, "")
    .replace(/^[\s:.\-–—]+|[\s:.\-–—]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return fallback;
  return cleaned.slice(0, 80);
}

/**
 * Deterministically extract cited candidate problems and topics from indexed past-exam pages.
 * Every candidate carries an exact verbatim quote substring from the source page.
 */
export function extractPastExamCandidatesDeterministic(
  pages: readonly { page: number; text: string; ocr?: boolean }[],
  meta: {
    document_id: string;
    revision_id: string;
    name: string;
    start_page: number;
  },
): { topics: string[]; candidates: ExamCandidateQuestion[] } {
  const candidates: ExamCandidateQuestion[] = [];
  const topicSeen = new Map<string, string>();

  for (const pageEntry of pages) {
    if (pageEntry.page < meta.start_page) continue;
    const rawText = pageEntry.text;
    const lines = rawText.split(/\r?\n/);
    const blocks: { headingIdx: number; label: string; rawTopic: string; lineOffset: number }[] = [];
    let offset = 0;
    for (let i = 0; i < lines.length; i++) {
      const trimmed = lines[i].trim();
      const match = trimmed.match(headingPattern);
      if (match) {
        blocks.push({
          headingIdx: i,
          label: `${trimmed.split(/\s+/)[0]} ${match[1]}`.slice(0, 80),
          rawTopic: match[2] ?? "",
          lineOffset: offset,
        });
      }
      offset += lines[i].length + 1;
    }

    for (let b = 0; b < blocks.length && candidates.length < 30; b++) {
      const current = blocks[b];
      const endLine = b + 1 < blocks.length ? blocks[b + 1].headingIdx : lines.length;
      const sliceLines = lines.slice(current.headingIdx, endLine);
      const rawBlock = sliceLines.join("\n").trim();
      if (rawBlock.length < 12) continue;

      const ptsMatch = rawBlock.match(pointsPattern);
      const parsedPts = ptsMatch ? Number(ptsMatch[1]) : null;
      const points = parsedPts !== null && parsedPts >= 1 && parsedPts <= 100 ? parsedPts : null;

      // Exact verbatim substring from pageEntry.text (capped to 400 chars for quote)
      const quoteStart = rawText.indexOf(sliceLines[0].trim(), Math.max(0, current.lineOffset - 4));
      const exactSlice = (quoteStart >= 0 ? rawText.slice(quoteStart, quoteStart + Math.min(rawBlock.length, 400)) : rawBlock.slice(0, 400)).trim();
      if (exactSlice.length < 10 || !rawText.includes(exactSlice)) continue;

      const firstContentLine = sliceLines.find((l, idx) => idx > 0 && l.trim().length > 0)?.trim() ?? "";
      const topic = cleanTopicLabel(current.rawTopic || firstContentLine.slice(0, 60), current.label);
      const topicKey = normalizeSearch(topic).trim().replace(/\s+/g, " ") || topic;
      if (!topicSeen.has(topicKey) && topicSeen.size < 30) topicSeen.set(topicKey, topic);

      const prompt = rawBlock.replace(/\s+/g, " ").trim().slice(0, 600);
      const source: LibraryPageEvidence = {
        document_id: meta.document_id,
        revision_id: meta.revision_id,
        name: meta.name,
        page: pageEntry.page,
        saved_index: null,
        quote: exactSlice,
        ...(pageEntry.ocr ? { ocr: true as const } : {}),
      };
      candidates.push(examCandidateQuestion.parse({
        label: current.label,
        topic: topicSeen.get(topicKey) ?? topic,
        prompt,
        points,
        source,
      }));
    }
  }

  return { topics: [...topicSeen.values()], candidates };
}

function wilsonBounds(successes: number, trials: number) {
  if (trials <= 0) return { low: null, high: null };
  // 80% Wilson interval (z = 1.28) gives realistic study uncertainty without pretending precision.
  const clamped = Math.max(0, Math.min(trials, successes));
  const zScore = 1.28;
  const p = clamped / trials;
  const z2 = zScore * zScore;
  const denom = 1 + z2 / trials;
  const center = (p + z2 / (2 * trials)) / denom;
  const variance = Math.max(0, (p * (1 - p) + z2 / (4 * trials)) / trials);
  const half = (zScore * Math.sqrt(variance)) / denom;
  return {
    low: Math.max(0, Math.round((center - half) * 100)),
    high: Math.min(100, Math.round((center + half) * 100)),
  };
}

function topicNorm(topic: string) {
  return normalizeSearch(topic).trim().replace(/\s+/gu, " ") || topic;
}

/**
 * Combine study card mastery, mock exam rubrics and past-exam topics into an
 * uncertainty-aware readiness assessment and revision schedule.
 */
export function computeExamReadiness({
  mastery,
  mockTopics,
  examTopics,
  startDay,
  targetDay,
}: {
  mastery: readonly TopicMastery[];
  mockTopics: readonly TopicRubric[];
  examTopics: readonly string[];
  startDay: string;
  targetDay: string;
}): ReadinessResponse {
  const start = Date.parse(startDay + "T00:00:00Z");
  const target = Date.parse(targetDay + "T00:00:00Z");
  const days = Math.floor((target - start) / 86_400_000);
  if (!Number.isFinite(days) || days < 1) {
    throw new RangeError("Choose an exam date after the start day.");
  }

  type Bucket = {
    topic: string;
    reviewed: number;
    remembered: number;
    activeCards: number;
    mockEarned: number;
    mockPossible: number;
    inPastExam: boolean;
  };

  const buckets = new Map<string, Bucket>();
  const ensure = (topic: string) => {
    const key = topicNorm(topic);
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = {
        topic,
        reviewed: 0,
        remembered: 0,
        activeCards: 0,
        mockEarned: 0,
        mockPossible: 0,
        inPastExam: false,
      };
      buckets.set(key, bucket);
    }
    return bucket;
  };

  for (const item of mastery) {
    const b = ensure(item.topic);
    b.activeCards += item.active_cards;
    b.reviewed += item.reviewed_cards;
    b.remembered += item.remembered_cards;
  }
  for (const item of mockTopics) {
    const b = ensure(item.topic);
    b.mockEarned += item.earned;
    b.mockPossible += item.possible;
  }
  for (const topic of examTopics) {
    ensure(topic).inPastExam = true;
  }

  const readinessEntries: { item: TopicReadinessItem; inPastExam: boolean }[] = [];
  for (const b of buckets.values()) {
    // Combine review trials and mock-point evidence (weighted cleanly without inflating point counts).
    const mockTrials = b.mockPossible > 0 ? Math.min(4, Math.max(1, Math.round(b.mockPossible / 3))) : 0;
    const clampedMockEarned = Math.max(0, Math.min(b.mockPossible, b.mockEarned));
    const clampedRemembered = Math.max(0, Math.min(b.reviewed, b.remembered));
    const mockSuccesses = b.mockPossible > 0 ? (clampedMockEarned / b.mockPossible) * mockTrials : 0;
    const totalTrials = b.reviewed + mockTrials;
    const totalSuccesses = clampedRemembered + mockSuccesses;
    const estimated = totalTrials > 0 ? Math.min(100, Math.max(0, Math.round((totalSuccesses / totalTrials) * 100))) : null;
    const { low, high } = wilsonBounds(totalSuccesses, totalTrials);
    const span = low !== null && high !== null ? high - low : 100;

    // Check disagreement between study recall and mock exam score.
    const reviewRate = b.reviewed >= 2 ? clampedRemembered / b.reviewed : null;
    const mockRate = b.mockPossible > 0 ? clampedMockEarned / b.mockPossible : null;
    const discordant = reviewRate !== null && mockRate !== null && Math.abs(reviewRate - mockRate) >= 0.35;

    let uncertainty: "high" | "medium" | "low";
    let reason: string;
    if (totalTrials < 3) {
      uncertainty = "high";
      reason = b.inPastExam
        ? "Appears in indexed past exam with limited practice evidence so far."
        : "Fewer than 3 graded or reviewed observations; estimate is highly uncertain.";
    } else if (discordant) {
      uncertainty = "high";
      reason = "Recent flashcard recall and mock-exam performance disagree; verify with written practice.";
    } else if (totalTrials < 7 || span > 30) {
      uncertainty = "medium";
      reason = "Moderate practice evidence; add another review or mock question to narrow uncertainty.";
    } else {
      uncertainty = "low";
      reason = "Consistent evidence across recent reviews and practice.";
    }

    readinessEntries.push({
      inPastExam: b.inPastExam,
      item: {
        topic: b.topic,
        evidence_count: totalTrials,
        estimated_percent: estimated,
        confidence_low: low,
        confidence_high: high,
        uncertainty,
        reason,
      },
    });
  }

  // Sort by lowest conservative bound (confidence_low ?? -1), then past-exam presence, then uncertainty.
  readinessEntries.sort((a, b) => {
    const scoreA = a.item.confidence_low ?? -1;
    const scoreB = b.item.confidence_low ?? -1;
    if (scoreA !== scoreB) return scoreA - scoreB;
    if (a.inPastExam !== b.inPastExam) return a.inPastExam ? -1 : 1;
    const uncOrder = { high: 0, medium: 1, low: 2 };
    return uncOrder[a.item.uncertainty] - uncOrder[b.item.uncertainty] || a.item.topic.localeCompare(b.item.topic);
  });
  const readinessItems = readinessEntries.map((entry) => entry.item);

  const needsWork = readinessItems.filter(
    (item) => (item.confidence_low ?? 0) < 75 || item.uncertainty === "high",
  );
  const sessionCount = needsWork.length ? Math.min(days, 14) : 0;
  const sessions = Array.from({ length: sessionCount }, (_, index) => {
    const item = needsWork[index % needsWork.length];
    const priority: "gap" | "uncertain" | "review" =
      item.estimated_percent !== null && item.estimated_percent < 65
        ? "gap"
        : item.uncertainty === "high"
          ? "uncertain"
          : "review";
    return {
      day: shiftStudyDay(startDay, Math.floor((index * days) / sessionCount)),
      topic: item.topic,
      uncertainty: item.uncertainty,
      priority,
    };
  });

  return readinessResponse.parse({
    topics: readinessItems.slice(0, 60),
    sessions,
    remaining_topics: needsWork.slice(sessionCount).map((t) => t.topic).slice(0, 60),
    disclaimer: examPrepDisclaimer,
  });
}
