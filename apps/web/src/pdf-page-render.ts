import type { PDFDocumentProxy } from "pdfjs-dist";

export async function renderPdfPage(pdf: PDFDocumentProxy, page: number, signal: AbortSignal, maxSide = 2048) {
  const original = await pdf.getPage(page);
  signal.throwIfAborted();
  const dimensions = original.getViewport({ scale: 1 });
  const largestSide = Math.max(dimensions.width, dimensions.height);
  if (!Number.isFinite(largestSide) || largestSide <= 0) throw new Error("Invalid page size");

  const viewport = original.getViewport({ scale: Math.min(2, maxSide / largestSide) });
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.ceil(viewport.width));
  canvas.height = Math.max(1, Math.ceil(viewport.height));
  // Paint appearances on the canvas without an HTML annotation or scripting layer.
  const task = original.render({ canvas, viewport });
  const cancel = () => task.cancel();
  signal.addEventListener("abort", cancel, { once: true });
  try {
    await task.promise;
    signal.throwIfAborted();
    return canvas;
  } finally {
    signal.removeEventListener("abort", cancel);
  }
}
