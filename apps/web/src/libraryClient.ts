import {
  libraryMaxPdfBytes,
  libraryMaxPdfPages,
  libraryPartBytes,
  mappedPdfMaxBytes,
  type LibraryRevision,
  type LibraryUpload,
} from "../../../packages/core/library";

export class LibraryHttpError extends Error {
  constructor(public status: number) {
    super("Library request failed");
  }
}

async function libraryResponse(path: string, init?: RequestInit) {
  const response = await fetch("/api/library" + path, {
    ...init,
    cache: "no-store",
    redirect: "error",
  });
  if (!response.ok) throw new LibraryHttpError(response.status);
  return response;
}

export async function libraryJson<T>(path: string, init?: RequestInit) {
  return (await (await libraryResponse(path, init)).json()) as T;
}

async function digest(bytes: Uint8Array<ArrayBuffer>) {
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return Array.from(hash, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function uploadLibraryPdf(
  file: File,
  metadata: { course_id: string; document_id?: string; name: string; source_url?: string },
  signal: AbortSignal,
  onProgress?: (completed: number, total: number) => void,
) {
  if (!file.size || file.size > libraryMaxPdfBytes)
    throw new Error("Choose a PDF up to 10 MB.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const sha256 = await digest(bytes);
  const { openLibraryPdf } = await import("./pdf");
  signal.throwIfAborted();

  const task = openLibraryPdf(bytes);
  let destroying: Promise<void> | undefined;
  const destroy = () => (destroying ??= task.destroy().catch(() => undefined));
  signal.addEventListener("abort", destroy, { once: true });
  let page_count: number;
  try {
    page_count = (await task.promise).numPages;
  } catch {
    signal.throwIfAborted();
    throw new Error("This PDF could not be opened.");
  } finally {
    signal.removeEventListener("abort", destroy);
    await destroy();
  }
  signal.throwIfAborted();
  if (page_count < 1 || page_count > libraryMaxPdfPages)
    throw new Error("Choose a PDF with at most 200 pages.");

  const upload = await libraryJson<LibraryUpload>("/uploads", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...metadata, sha256, byte_length: file.size, page_count }),
    signal,
  });
  if (upload.state === "ready") return upload;

  const path = "/uploads/" + encodeURIComponent(upload.revision_id);
  const partCount = Math.ceil(file.size / libraryPartBytes);
  onProgress?.(0, partCount);
  for (let index = 0; index < partCount; index++) {
    const start = index * libraryPartBytes;
    await libraryResponse(path + "/parts/" + index, {
      method: "PUT",
      body: file.slice(start, start + libraryPartBytes),
      headers: { "Content-Type": "application/octet-stream" },
      signal,
    });
    onProgress?.(index + 1, partCount);
  }
  return libraryJson<LibraryUpload>(path + "/finish", { method: "POST", signal });
}

export async function readLibraryPdf(revision: LibraryRevision, signal: AbortSignal) {
  const { byte_length } = revision;
  if (!Number.isInteger(byte_length) || byte_length < 1 || byte_length > libraryMaxPdfBytes)
    throw new Error("Invalid PDF size");

  const bytes = new Uint8Array(byte_length);
  const partPath = "/revisions/" + encodeURIComponent(revision.id) + "/parts/";
  for (let index = 0; index * libraryPartBytes < byte_length; index++) {
    const start = index * libraryPartBytes;
    const response = await libraryResponse(partPath + index, { signal });
    const part = new Uint8Array(await response.arrayBuffer());
    if (part.length !== Math.min(libraryPartBytes, byte_length - start))
      throw new Error("Incomplete PDF");
    bytes.set(part, start);
  }
  if ((await digest(bytes)) !== revision.sha256)
    throw new Error("Invalid PDF checksum");
  signal.throwIfAborted();
  return bytes;
}

export async function readMappedPdf(
  materialId: string,
  sha256: string,
  signal: AbortSignal,
) {
  const response = await libraryResponse(
    "/mapped/" + encodeURIComponent(materialId) + "/original",
    { signal, headers: { "X-UniLens-Expected-SHA256": sha256 } },
  );
  const length = Number(response.headers.get("Content-Length"));
  const expected = response.headers.get("X-UniLens-Original-SHA256") ?? "";
  if (!Number.isInteger(length) || length < 1 || length > mappedPdfMaxBytes ||
      expected !== sha256)
    throw new Error("Missing mapped PDF identity");

  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.length !== length || (await digest(bytes)) !== expected)
    throw new Error("Mapped PDF does not match the indexed file");
  signal.throwIfAborted();
  return bytes;
}

export async function removeLibraryDocument(documentId: string, signal: AbortSignal) {
  await libraryResponse("/documents/" + encodeURIComponent(documentId), {
    method: "DELETE",
    signal,
  });
}
