import type { AnnotationRegion } from "./annotations";

export const libraryVisualRegionSide = 1024;
export const libraryVisualPngBytes = 512 * 1024;

export type LibraryVisualQuestion = {
  question: string;
  language: "en" | "de" | "vi";
  page: number;
  region: AnnotationRegion;
  png_base64: string;
};

export type LibraryVisualCitation = {
  id: "1";
  revision_id: string;
  page: number;
  name: string;
  region: AnnotationRegion;
};

export type LibraryVisualAnswer =
  | { supported: false; answer: ""; citation: null }
  | { supported: true; answer: string; citation: LibraryVisualCitation };
