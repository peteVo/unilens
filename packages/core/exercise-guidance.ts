import { z } from "zod";
import { exerciseEvidence, exerciseMatchInput } from "./exercise-tutor";

export const exerciseGuidanceInput = exerciseMatchInput.extend({
  language: z.enum(["en", "de", "vi"]),
  stage: z.enum(["first_hint", "next_hint", "worked", "feedback"]),
  source: exerciseEvidence,
  attempt: z.string().trim().min(1).max(2000).optional(),
}).refine(({ stage, attempt }) => stage === "feedback" ? attempt !== undefined : attempt === undefined);

export const exerciseGuidanceResult = z.discriminatedUnion("supported", [
  z.object({ supported: z.literal(true), answer: z.string().trim().min(1).max(6000), evidence: exerciseEvidence }),
  z.object({ supported: z.literal(false), answer: z.literal(""), evidence: z.null() }),
]);

export type ExerciseGuidanceInput = z.infer<typeof exerciseGuidanceInput>;
export type ExerciseGuidanceResult = z.infer<typeof exerciseGuidanceResult>;
