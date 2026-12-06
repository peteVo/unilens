import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";
import { libraryMaxPdfPages, type LibraryRevision } from "../../../packages/core/library";
import {
  libraryTextDocumentChars,
  libraryTextPageChars,
  type LibraryTextIndex,
} from "../../../packages/core/library-text";
import { libraryJson, readLibraryPdf } from "./libraryClient";

export async function readLibraryPage(
  page: PDFPageProxy,
  limit: number,
  signal: AbortSignal,
) {
  signal.throwIfAborted();
  const reader = page.streamTextContent().getReader();
  const cancel = () => { void reader.cancel().catch(() => undefined); };
  signal.addEventListener("abort", cancel, { once: true });
  let value = "";
  try {
    while (value.length <= limit) {
      const { value: chunk, done } = await reader.read();
      signal.throwIfAborted();
      if (done) break;
      for (const item of chunk.items) {
        if ("str" in item) value += item.str + (item.hasEOL ? "\n" : " ");
        if (value.length > limit) break;
      }
    }
    return { value: value.slice(0, limit), truncated: value.length > limit };
  } finally {
    signal.removeEventListener("abort", cancel);
    cancel();
  }
}

async function indexLibraryText(pdf: PDFDocumentProxy, signal: AbortSignal) {
  signal.throwIfAborted();
  const deadline = AbortSignal.timeout(15_000);
  const readSignal = AbortSignal.any([signal, deadline]);
  const result: LibraryTextIndex = { pages: [], partial: false };
  const size = new TextEncoder();
  let remaining = libraryTextDocumentChars;
  let remainingBytes = 1_750_000;
  let stop: () => void = () => {};
  const stopped = new Promise<never>((_, reject) => {
    stop = () => reject(readSignal.reason);
    readSignal.addEventListener("abort", stop, { once: true });
  });
  try {
    for (let page = 1; page <= pdf.numPages; page++) {
      const original = await Promise.race([pdf.getPage(page), stopped]);
      const text = await readLibraryPage(original, Math.min(remaining, libraryTextPageChars), readSignal);
      if (text.value.trim()) {
        const row = { page, text: text.value };
        const bytes = size.encode(JSON.stringify(row)).byteLength + 1;
        if (bytes > remainingBytes) {
          result.partial = true;
          break;
        }
        result.pages.push(row);
        remaining -= row.text.length;
        remainingBytes -= bytes;
      }
      result.partial ||= text.truncated;
      if (remaining === 0 && page < pdf.numPages) {
        result.partial = true;
        break;
      }
    }
  } catch (error) {
    signal.throwIfAborted();
    if (!deadline.aborted) throw error;
    result.partial = true;
  } finally {
    readSignal.removeEventListener("abort", stop);
  }
  return result;
}

export async function saveLibraryTextIndex(revisionId: string, pdf: PDFDocumentProxy, signal: AbortSignal) {
  const result = await indexLibraryText(pdf, signal);
  await libraryJson("/revisions/" + encodeURIComponent(revisionId) + "/search-text", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(result),
    signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
  });
  return result;
}

export async function indexSavedLibraryPdf(revision: LibraryRevision, signal: AbortSignal) {
  const bytes = await readLibraryPdf(revision, signal);
  const { openLibraryPdf } = await import("./pdf");
  signal.throwIfAborted();
  const task = openLibraryPdf(bytes);
  let destruction: Promise<void> | undefined;
  const stop = () => (destruction ??= task.destroy().catch(() => undefined));
  signal.addEventListener("abort", stop, { once: true });
  try {
    const pdf = await task.promise;
    if (pdf.numPages > libraryMaxPdfPages || pdf.numPages !== revision.page_count)
      throw new Error("PDF page count does not match the saved revision");
    return await saveLibraryTextIndex(revision.id, pdf, signal);
  } finally {
    signal.removeEventListener("abort", stop);
    await stop();
  }
}
