import { z } from "zod";

export const libraryPageEvidence = z.object({
  document_id: z.string().min(1).max(100),
  revision_id: z.string().min(1).max(100).nullable(),
  name: z.string().min(1).max(250),
  page: z.number().int().min(1).max(2000).nullable(),
  saved_index: z.number().int().min(1).max(200).nullable(),
  quote: z.string().min(1).max(720),
  ocr: z.literal(true).optional(),
}).refine(({ revision_id, page, saved_index }) =>
  revision_id === null ? saved_index !== null : saved_index === null && page !== null);

export type LibraryPageEvidence = z.infer<typeof libraryPageEvidence>;
