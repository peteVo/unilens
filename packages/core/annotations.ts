import { z } from "zod";
import { libraryMaxPdfPages } from "./library";

export const annotationPage = z.number().int().min(1).max(libraryMaxPdfPages);
export const annotationText = z.string().trim().min(1).max(4000)
  .refine((value) => !value.includes("\0"), "Annotation text contains an invalid character");
export const annotationRegion = z.object({
  left: z.number().min(0).lt(1),
  top: z.number().min(0).lt(1),
  width: z.number().gt(0).max(1),
  height: z.number().gt(0).max(1),
}).refine(
  ({ left, top, width, height }) => left + width <= 1 && top + height <= 1,
  "Annotation region must fit on the original page",
);
export const annotationInput = z.object({
  page: annotationPage,
  note: annotationText,
  quote: z.string().max(4000).default(""),
  region: annotationRegion.nullable().default(null),
});

export type AnnotationRegion = z.infer<typeof annotationRegion>;
export type PdfAnnotation = z.infer<typeof annotationInput> & {
  id: string;
  created_at: string;
  updated_at: string;
};
