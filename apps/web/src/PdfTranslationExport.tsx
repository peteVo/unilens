import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { PDFDocumentProxy } from "pdfjs-dist";
import type { LibraryRevision } from "../../../packages/core/library";
import type { LibraryPageTranslation } from "../../../packages/core/library-translation";
import { renderPdfPage } from "./pdf-page-render";
import { useText } from "./text";

type ReadyTranslation = Extract<LibraryPageTranslation, { status: "ready" }>;
type ExportPage = { translation: ReadyTranslation; image: string };
type Preview = { first: number; last: number; pages: ExportPage[]; missing: number[]; failed: number[] };
type ExportProps = {
  revision: LibraryRevision;
  pdf: PDFDocumentProxy;
  originalPage: number;
  languagePair: string;
  readTranslation: (page: number, signal: AbortSignal) => Promise<LibraryPageTranslation>;
  renderNotices: (translation: ReadyTranslation) => ReactNode;
};

const maxExportPages = 8;
const maxImageDataLength = 4_000_000;

async function originalImage(pdf: PDFDocumentProxy, page: number, signal: AbortSignal) {
  for (const side of [1600, 840]) {
    const canvas = await renderPdfPage(pdf, page, signal, side);
    const image = canvas.toDataURL("image/png");
    canvas.width = canvas.height = 0;
    signal.throwIfAborted();
    if (image.startsWith("data:image/png;base64,") && image.length <= maxImageDataLength) return image;
  }
  throw new Error("Could not encode the PDF page");
}

function ExportDialog({ revision, pdf, originalPage, languagePair, readTranslation, renderNotices, onClose }:
  ExportProps & { onClose: () => void }) {
  const tx = useText();
  const heading = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const print = useRef<HTMLButtonElement>(null);
  const request = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [preview, setPreview] = useState<Preview>();
  const maxPage = Math.min(pdf.numPages, revision.page_count);

  useEffect(() => {
    dialog.current?.showModal();
    return () => request.current?.abort();
  }, []);

  async function prepare(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (request.current) return;
    const data = new FormData(event.currentTarget);
    const first = Number(data.get("first"));
    const last = Number(data.get("last"));
    setError("");
    setPreview(undefined);
    if (!Number.isInteger(first) || !Number.isInteger(last) ||
        first < 1 || last < first || last > maxPage || last - first + 1 > maxExportPages) {
      setError("Choose a range of up to {0} original pages.");
      return;
    }

    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(60_000)]);
    const result: Preview = { first, last, pages: [], missing: [], failed: [] };
    for (let page = first; page <= last && !controller.signal.aborted; page++) {
      if (signal.aborted) {
        result.failed.push(page);
        continue;
      }
      const deadline = AbortSignal.any([signal, AbortSignal.timeout(15_000)]);
      try {
        const translation = await readTranslation(page, deadline);
        if (translation.status !== "ready") {
          result.missing.push(page);
          continue;
        }
        const image = await originalImage(pdf, page, deadline);
        const rendered = new Image();
        rendered.src = image;
        await rendered.decode();
        deadline.throwIfAborted();
        result.pages.push({ translation, image });
      } catch {
        result.failed.push(page);
      }
    }
    if (controller.signal.aborted) return;
    request.current = null;
    setPreview(result);
    setBusy(false);
  }

  useEffect(() => {
    if (preview?.pages.length) print.current?.focus();
  }, [preview]);

  return createPortal(
    <dialog ref={dialog} onClose={onClose} aria-labelledby={heading} className="translation-export-dialog">
      <header className="translation-export-controls">
        <h2 id={heading}>{tx("Export translated PDF pages")}</h2>
        <button type="button" className="secondary" onClick={() => dialog.current?.close()}>{tx("Close")}</button>
      </header>
      <div className="translation-export-controls">
        <p>{tx("Choose up to {0} consecutive pages. The export includes only saved translations for {1}.", maxExportPages, languagePair)}</p>
        <p>{tx("Original pages are printed as images. Long translations continue on additional pages.")}</p>
        <form className="translation-export-range" onSubmit={(event) => void prepare(event)}>
          <label>{tx("First original page")}
            <input name="first" type="number" min={1} max={maxPage} step={1} defaultValue={originalPage} required disabled={busy} />
          </label>
          <label>{tx("Last original page")}
            <input name="last" type="number" min={1} max={maxPage} step={1} defaultValue={originalPage} required disabled={busy} />
          </label>
          <button type="submit" className="secondary" disabled={busy}>{tx("Prepare preview")}</button>
        </form>
        {error && <p role="alert">{tx(error, maxExportPages)}</p>}
        {busy && <p role="status">{tx("Preparing PDF export…")}</p>}
        {preview && !preview.pages.length && <div role="status">
          {preview.missing.length > 0 && <p>{tx("Pages without a saved translation: {0}", preview.missing.join(", "))}</p>}
          {preview.failed.length > 0 && <p>{tx("Pages that could not be prepared: {0}", preview.failed.join(", "))}</p>}
        </div>}
        {preview && preview.pages.length > 0 && <button type="button" ref={print} onClick={() => window.print()}>
          {tx("Print or save PDF")}
        </button>}
      </div>
      {preview?.pages.map(({ translation, image }, index) => (
        <article className="translation-export-page" key={translation.page}>
          <header>
            <h3>{tx("Original page {0}", translation.page)}</h3>
            <p>{revision.name}</p>
            <p className="translation-export-revision">{tx("PDF revision {0}", revision.id)}</p>
            {index === 0 && (preview.missing.length > 0 || preview.failed.length > 0) && <div role="note">
              <strong>{tx("Partial export of original pages {0}–{1}", preview.first, preview.last)}</strong>
              {preview.missing.length > 0 && <p>{tx("Pages without a saved translation: {0}", preview.missing.join(", "))}</p>}
              {preview.failed.length > 0 && <p>{tx("Pages that could not be prepared: {0}", preview.failed.join(", "))}</p>}
            </div>}
          </header>
          <img className="translation-export-image" src={image} alt={tx("Original page {0}", translation.page)} />
          <h4>{tx("Page {0} translation", translation.page)} · {languagePair}</h4>
          {renderNotices(translation)}
          <p className="library-transcript" lang={translation.target_language}>{translation.text}</p>
        </article>
      ))}
    </dialog>,
    document.body,
  );
}

export function PdfTranslationExport(props: ExportProps) {
  const tx = useText();
  const [open, setOpen] = useState(false);
  const launch = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button type="button" className="secondary" ref={launch} onClick={() => setOpen(true)}>
        {tx("Export translated PDF pages")}
      </button>
      {open && <ExportDialog {...props} onClose={() => {
        setOpen(false);
        launch.current?.focus();
      }} />}
    </>
  );
}
