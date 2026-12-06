import type { DocumentPage } from "./deadlines";

export const libraryPartBytes = 512 * 1024;
export const libraryMaxPdfBytes = 10_000_000;
export const libraryMaxPdfPages = 200;
export const libraryAccountBytes = 100_000_000;
export const mappedPdfMaxBytes = 50_000_000;
export const mappedPdfMaxPages = 2000;

export type LibraryRevision = {
  id: string;
  name: string;
  source_url: string;
  sha256: string;
  byte_length: number;
  // The uploader reports this value. The reader counts the original PDF pages.
  page_count: number;
  created_at: string;
  text_indexed?: boolean;
  text_partial?: boolean;
};

export type LibraryDocument = {
  id: string;
  course_id: string;
  name: string;
  source_url: string;
  created_at: string;
  kind: "pdf" | "material";
  available: boolean;
  mapped_sha256?: string;
  revisions: LibraryRevision[];
};

export type LibraryMaterialPage = {
  index: number;
  page_count: number;
  page: DocumentPage;
};

export type LibraryUpload = {
  document_id: string;
  revision_id: string;
  state: "uploading" | "ready";
};

export interface LibraryFileStore {
  put(sha256: string, bytes: Uint8Array): Promise<void>;
  readRange(sha256: string, offset: number, length: number, expectedSize: number): Promise<Uint8Array | null>;
  delete(sha256: string): Promise<void>;
}
