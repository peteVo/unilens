import { z } from "zod";
import { libraryMaxPdfPages } from "./library";

export const pastExamLimit = 100;
export const pastExamCourse = z.string().min(1).max(100);
const sourceId = z.string().regex(/^[A-Za-z0-9_-]{1,100}$/);
const metadata = z.object({
  title: z.string().trim().min(1).max(160),
  sitting_day: z.iso.date().nullable(),
  provenance_note: z.string().trim().max(500),
});

export const pastExamImport = metadata.extend({
  course_id: pastExamCourse,
  revision_id: sourceId,
  page: z.number().int().min(1).max(libraryMaxPdfPages),
});

export const pastExamEdit = metadata.extend({
  expected_version: z.number().int().positive(),
  archived: z.boolean(),
});

export const pastExam = pastExamImport.extend({
  id: z.string().uuid(),
  document_id: sourceId,
  source_name: z.string().min(1).max(250),
  source_url: z.string().max(4000),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  available: z.boolean(),
  archived: z.boolean(),
  version: z.number().int().positive(),
  created_at: z.iso.datetime(),
  updated_at: z.iso.datetime(),
});
export const pastExamIndex = z.object({ exams: z.array(pastExam).max(pastExamLimit) });

export type PastExamImport = z.infer<typeof pastExamImport>;
export type PastExamEdit = z.infer<typeof pastExamEdit>;
export type PastExam = z.infer<typeof pastExam>;
export type PastExamIndex = z.infer<typeof pastExamIndex>;
