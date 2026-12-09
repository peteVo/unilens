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

// A point-in-time check of one managed original, not a backup or a continuing guarantee.
export type ManagedIntegrity = "verified" | "missing" | "changed" | "unreadable" | "uncertain";
export interface LibraryFileStore {
  /** Only the native desktop store implements this user-initiated, read-only capability. */
  verifyOriginal?(sha256: string, expectedSize: number, signal: AbortSignal): Promise<ManagedIntegrity>;
  put(sha256: string, bytes: Uint8Array): Promise<void>;
  readRange(sha256: string, offset: number, length: number, expectedSize: number): Promise<Uint8Array | null>;
  delete(sha256: string): Promise<void>;
}
