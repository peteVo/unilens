import { useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { z } from "zod";
import type { LibraryPageOcr } from "../../../packages/core/library-translation";
import { LibraryHttpError, libraryJson } from "./libraryClient";
import { readLibraryPage } from "./libraryText";
import { boundedPdfImage, pngPrefix } from "./pdf-page-image";
import { useText } from "./text";

type Props = {
  revisionId: string;
  pdf: PDFDocumentProxy;
  page: number;
  getOriginalCanvas: () => HTMLCanvasElement | null;
  refreshTranslation: () => void;
};

const response = z.object({
  page: z.number().int().positive(),
  status: z.enum(["ready", "running", "failed", "unavailable"]),
});

export function PdfScanTranslation({ revisionId, pdf, page, getOriginalCanvas, refreshTranslation }: Props) {
  const tx = useText();
  const trigger = useRef<HTMLButtonElement>(null);
  const request = useRef<AbortController | null>(null);
  const [canvas, setCanvas] = useState<HTMLCanvasElement>();
  const [image, setImage] = useState("");
  const [imageLoaded, setImageLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [problem, setProblem] = useState("");

  function closePreview() {
    request.current?.abort();
    request.current = null;
    setCanvas(undefined);
    setImage("");
    setImageLoaded(false);
    setBusy(false);
    setMessage("");
    setProblem("");
    trigger.current?.focus();
  }

  useEffect(() => {
    if (!canvas) return;
    const preview = new AbortController();
    const signal = AbortSignal.any([preview.signal, AbortSignal.timeout(15_000)]);
    void (async () => {
      try {
        const original = await pdf.getPage(page);
        const source = await readLibraryPage(original, 100, signal);
        if (source.truncated || source.value.trim()) {
          setProblem("This page has selectable text. Check the translation status after indexing.");
          return;
        }
        const previewImage = await boundedPdfImage(canvas, signal);
        if (!signal.aborted) setImage(previewImage);
      } catch {
        if (!preview.signal.aborted) setProblem("The scanned page preview could not be prepared.");
      }
    })();
    return () => {
      preview.abort();
      request.current?.abort();
      request.current = null;
    };
  }, [canvas, page, pdf]);

  async function recognize() {
    if (!imageLoaded || request.current) return;
    const controller = new AbortController();
    request.current = controller;
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(95_000)]);
    setBusy(true);
    setMessage("");
    setProblem("");
    try {
      const result: LibraryPageOcr = response.parse(await libraryJson<unknown>(
        "/revisions/" + encodeURIComponent(revisionId) + "/translation-ocr", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ page, png_base64: image.slice(pngPrefix.length) }),
          signal,
        },
      ));
      signal.throwIfAborted();
      if (result.page !== page) throw new Error("Recognition context changed");
      if (result.status === "ready" || result.status === "unavailable") refreshTranslation();
      else if (result.status === "running") setMessage("Recognition is running. Check the translation status shortly.");
      else setProblem("OCR did not return readable text. Check the original or try again.");
    } catch (error) {
      if (!controller.signal.aborted) setProblem(error instanceof LibraryHttpError && error.status === 503
        ? "Local OCR is unavailable. Start Ollama with cloud features disabled and install glm-ocr:latest."
        : "The scanned page could not be recognized. Try again.");
    } finally {
      if (request.current === controller) {
        request.current = null;
        setBusy(false);
      }
    }
  }

  function toggle() {
    if (canvas) closePreview();
    else {
      const original = getOriginalCanvas();
      if (original) setCanvas(original);
      else setProblem("The scanned page preview could not be prepared.");
    }
  }

  return (
    <div className="library-scan-preview">
      <button type="button" className="secondary" ref={trigger} aria-expanded={Boolean(canvas)} onClick={toggle}>
        {tx(canvas ? "Close scanned page preview" : "Preview scanned page")}
      </button>
      {canvas && <>
        {!image && !problem && <p role="status">{tx("Preparing the image preview…")}</p>}
        {image && <>
          <img src={image} alt={tx("Preview of scanned original page {0}", page)}
            onLoad={() => setImageLoaded(true)} onError={() => {
              setImage("");
              setImageLoaded(false);
              setProblem("The scanned page preview could not be prepared.");
            }} />
          <p>{tx("Recognize this page with local OCR before translating. Check recognized text against the original.")}</p>
          <button type="button" disabled={!imageLoaded || busy} onClick={() => void recognize()}>
            {tx("Recognize page text locally")}
          </button>
        </>}
        {busy && <p role="status">{tx("Recognizing text from this scanned page…")}</p>}
        {message && <p role="status">{tx(message)}</p>}
      </>}
      {problem && <p role="alert">{tx(problem)}</p>}
    </div>
  );
}
