export type LibraryTranslationLanguage = "en" | "de" | "vi";

export type LibraryTranslationRequest = {
  page: number;
  source_language: LibraryTranslationLanguage;
  target_language: LibraryTranslationLanguage;
};

export type LibraryPageTranslation = LibraryTranslationRequest & (
  | {
      status: "ready";
      text: string;
      partial: boolean;
      preserved: boolean;
      uncertain: boolean;
      ocr?: true;
    }
  | { status: "untranslated" | "unavailable" | "stale" | "running" | "failed" }
);

export type LibraryPageOcr = {
  page: number;
  status: "ready" | "running" | "failed" | "unavailable";
};

export const libraryTranslationSourceChars = 6000;
export const libraryTranslationOutputChars = 16_000;
export const libraryTranslationJobLimit = 500;
