import { z } from "zod";

export const exerciseMatchInput = z.object({
  course_id: z.string().min(1).max(100),
  exercise: z.string().trim().min(1).max(2000),
});

export const exerciseEvidence = z.object({
  document_id: z.string().min(1).max(100),
  revision_id: z.string().min(1).max(100).nullable(),
  name: z.string().min(1).max(250),
  page: z.number().int().min(1).max(2000).nullable(),
  saved_index: z.number().int().min(1).max(200).nullable(),
  quote: z.string().min(1).max(720),
  ocr: z.literal(true).optional(),
  matched_terms: z.array(z.string().min(1).max(100)).min(1).max(24),
}).refine(({ revision_id, page, saved_index }) =>
  revision_id === null ? saved_index !== null : saved_index === null && page !== null);

export const exerciseMatchResult = z.object({
  status: z.enum(["matched", "ambiguous", "unsupported"]),
  evidence: z.array(exerciseEvidence).max(6),
  partial: z.boolean(),
}).refine(({ status, evidence: matches }) => status === "unsupported" ? matches.length === 0 : matches.length > 0);

export type ExerciseMatchInput = z.infer<typeof exerciseMatchInput>;
export type ExerciseEvidence = z.infer<typeof exerciseEvidence>;
export type ExerciseMatchResult = z.infer<typeof exerciseMatchResult>;
