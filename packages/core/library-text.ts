export const libraryTextPageChars = 50_000;
export const libraryTextDocumentChars = 500_000;
export const libraryTextAccountBytes = 5_000_000;

export type LibraryTextIndex = {
  pages: { page: number; text: string }[];
  partial: boolean;
};

export type LibrarySearchHit = {
  document_id: string;
  revision_id: string | null;
  name: string;
  page: number | null;
  quote: string;
  ocr?: boolean;
};

export type LibrarySearchResult = {
  hits: LibrarySearchHit[];
  partial: boolean;
};
