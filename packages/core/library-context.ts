import type { AnnotationRegion } from "./annotations";

export const libraryContextQuoteChars = 4000;
export const libraryContextMaxQuotes = 20;

export type LibraryContextEvidence =
  | { kind: "text"; quotes: string[] }
  | { kind: "region"; quotes: string[]; region: AnnotationRegion };

export type LibraryContextQuestion = {
  question: string;
  language: "en" | "de" | "vi";
  page: number;
  evidence: LibraryContextEvidence;
};

export type LibraryContextAnswer = {
  answer: string;
  supported: boolean;
  reason?: "selection_not_indexed";
  citations: {
    id: string;
    revision_id: string;
    page: number;
    name: string;
    quote: string;
  }[];
};
