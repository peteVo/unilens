import { z } from "zod";
import { libraryPageEvidence } from "./library-evidence";

export const studyCourseId = z.string().min(1).max(100);
const day = z.iso.date();
const box = z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]);
const outcome = z.enum(["remembered", "again"]);
const topic = z.string().trim().min(1).max(80);
const prompt = z.string().trim().min(1).max(1500);
const flashcard = z.object({
  kind: z.literal("flashcard"),
  topic,
  prompt,
  answer: z.string().trim().min(1).max(1500),
});
export const studyQuizContent = z.object({
  kind: z.literal("quiz"),
  topic,
  prompt,
  choices: z.array(z.string().trim().min(1).max(400)).min(2).max(4),
  correct_choice: z.number().int().min(0).max(3),
  explanation: z.string().trim().max(1500),
}).refine(({ choices, correct_choice }) => correct_choice < choices.length && new Set(choices).size === choices.length);

export const studyContent = z.discriminatedUnion("kind", [flashcard, studyQuizContent]);
export const studyCreateInput = z.object({
  course_id: studyCourseId,
  source: libraryPageEvidence,
  content: studyContent,
});
export const studyEditInput = z.object({
  expected_version: z.number().int().positive(),
  source: libraryPageEvidence,
  content: studyContent,
});
export const studyArchiveInput = z.object({
  expected_version: z.number().int().positive(),
  archived: z.boolean(),
});

export const studyCard = studyCreateInput.extend({
  id: z.string().uuid(),
  box,
  due_day: day,
  version: z.number().int().positive(),
  created_at: z.iso.datetime(),
  updated_at: z.iso.datetime(),
  archived: z.boolean(),
});

export const studyReviewInput = z.object({
  id: z.string().uuid(),
  expected_version: z.number().int().positive(),
  response: z.discriminatedUnion("kind", [
    z.object({
      kind: z.literal("flashcard"),
      outcome,
      grade: z.enum(["again", "hard", "good", "easy"]).optional(),
    }).refine(({ outcome, grade }) =>
      grade === undefined || outcome === (grade === "again" ? "again" : "remembered"),
    "Flashcard grade must match the reported review outcome."),
    z.object({ kind: z.literal("quiz"), choice: z.number().int().min(0).max(3) }),
  ]),
});
export const studyReviewEvent = z.object({
  id: z.string().uuid(),
  card_id: z.string().uuid(),
  outcome,
  choice: z.number().int().min(0).max(3).nullable(),
  reviewed_at: z.iso.datetime(),
  review_day: day,
  due_day: day,
  box,
  interval_days: z.number().int().positive(),
});
export const studyWorkspace = z.object({ today: day, cards: z.array(studyCard).max(200) });
export const studyReviewResult = z.object({ card: studyCard, review: studyReviewEvent });
export const studyHistory = z.object({ reviews: z.array(studyReviewEvent).max(50) });

export type StudyCreateInput = z.infer<typeof studyCreateInput>;
export type StudyEditInput = z.infer<typeof studyEditInput>;
export type StudyArchiveInput = z.infer<typeof studyArchiveInput>;
export type StudyCard = z.infer<typeof studyCard>;
export type StudyWorkspace = z.infer<typeof studyWorkspace>;
export type StudyReviewInput = z.infer<typeof studyReviewInput>;
export type StudyReviewEvent = z.infer<typeof studyReviewEvent>;
export type StudyReviewResult = z.infer<typeof studyReviewResult>;
export type StudyHistory = z.infer<typeof studyHistory>;
export const studyCardLimit = 200;
