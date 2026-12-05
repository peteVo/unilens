import { z } from "zod";
import { libraryPageEvidence } from "./library-evidence";

export const exerciseMatchInput = z.object({
  course_id: z.string().min(1).max(100),
  exercise: z.string().trim().min(1).max(2000),
});

export const exerciseEvidence = libraryPageEvidence.safeExtend({
  matched_terms: z.array(z.string().min(1).max(100)).min(1).max(24),
});

export const exerciseMatchResult = z.object({
  status: z.enum(["matched", "ambiguous", "unsupported"]),
  evidence: z.array(exerciseEvidence).max(6),
  partial: z.boolean(),
}).refine(({ status, evidence: matches }) => status === "unsupported" ? matches.length === 0 : matches.length > 0);

export type ExerciseMatchInput = z.infer<typeof exerciseMatchInput>;
export type ExerciseEvidence = z.infer<typeof exerciseEvidence>;
export type ExerciseMatchResult = z.infer<typeof exerciseMatchResult>;
