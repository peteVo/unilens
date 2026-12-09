import { useContext, useEffect, useId, useRef, useState, type PointerEvent } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { libraryMaxPdfPages, mappedPdfMaxPages } from "../../../packages/core/library";
import { annotationRegion, type AnnotationRegion } from "../../../packages/core/annotations";
import { libraryContextQuoteChars } from "../../../packages/core/library-context";
import type {
  LibraryMaterialPage,
  LibraryRevision,
} from "../../../packages/core/library";
import { libraryJson, readLibraryPdf, readMappedPdf } from "./libraryClient";
import { LanguageContext, useText } from "./text";
import { PdfAnnotations } from "./PdfAnnotations";
import { PdfContextQuestion } from "./PdfContextQuestion";
import { PdfVisualQuestion } from "./PdfVisualQuestion";
import { PdfPageTranslation, type TranslationLanguages } from "./PdfPageTranslation";
import { readLibraryPage, saveLibraryTextIndex } from "./libraryText";
import { renderPdfPage } from "./pdf-page-render";
import { libraryTextPageChars } from "../../../packages/core/library-text";

function PageControls({
  index,
  count,
  onChange,
}: {
  index: number;
  count: number;
  onChange: (page: number) => void;
}) {
  const tx = useText();
  const picker = useRef<HTMLSelectElement>(null);
  function step(next: number, trigger: HTMLButtonElement) {
    // At either boundary the active button becomes disabled; keep keyboard
    // navigation in the controls rather than dropping focus to the document.
    if ((next === 1 || next === count) && document.activeElement === trigger) picker.current?.focus();
    onChange(next);
  }
  return (
    <div className="library-page-controls">
      <button
        type="button"
        className="secondary"
        disabled={index <= 1}
        onClick={event => step(index - 1, event.currentTarget)}
      >
        {tx("Previous page")}
      </button>
      <label>
        {tx("Go to page")}
        <select
          ref={picker}
          value={index}
          onChange={(event) => onChange(Number(event.currentTarget.value))}
        >
          {Array.from({ length: count }, (_, position) => (
            <option key={position + 1} value={position + 1}>
              {position + 1}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        className="secondary"
        disabled={index >= count}
        onClick={event => step(index + 1, event.currentTarget)}
      >
        {tx("Next page")}
      </button>
    </div>
  );
}

function PdfPage({ pdf, page, revision, visualMode, translation }: {
  pdf: PDFDocumentProxy;
  page: number;
  revision?: LibraryRevision;
  visualMode: boolean;
  translation?: {
    open: boolean;
    pair: TranslationLanguages;
    setOpen: (open: boolean) => void;
    setPair: (pair: TranslationLanguages) => void;
  };
}) {
  const tx = useText();
  const revisionId = revision?.id;
  const surface = useRef<HTMLDivElement>(null);
  const figure = useRef<HTMLElement>(null);
  const transcript = useRef<HTMLParagraphElement>(null);
  const visualAction = useRef<HTMLButtonElement>(null);
  const translationHeading = useRef<HTMLHeadingElement>(null);
  const translationId = useId();
  const [renderState, setRenderState] = useState<"loading" | "ready" | "error">("loading");
  const [showText, setShowText] = useState(false);
  const [text, setText] = useState<{ value: string; truncated: boolean } | null>(null);
  const [textFailed, setTextFailed] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [quote, setQuote] = useState("");
  const [region, setRegion] = useState<AnnotationRegion | null>(null);
  const [preview, setPreview] = useState<AnnotationRegion | null>(null);
  const [quoteFailed, setQuoteFailed] = useState(false);
  const [askSource, setAskSource] = useState<"text" | "region" | { canvas: HTMLCanvasElement } | null>(null);
  const pointer = useRef<{ id: number; left: number; top: number } | null>(null);

  useEffect(() => {
    const request = new AbortController();
    const timeout = window.setTimeout(() => {
      request.abort();
      setRenderState("error");
    }, 20_000);
    void renderPdfPage(pdf, page, request.signal)
      .then((canvas) => {
        request.signal.throwIfAborted();
        canvas.setAttribute("aria-hidden", "true");
        surface.current?.replaceChildren(canvas);
        setRenderState("ready");
      })
      .catch(() => { if (!request.signal.aborted) setRenderState("error"); })
      .finally(() => window.clearTimeout(timeout));
    return () => {
      request.abort();
      window.clearTimeout(timeout);
    };
  }, [page, pdf]);

  useEffect(() => {
    if (!showText || text || textFailed) return;
    const request = new AbortController();
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(15_000)]);
    void (async () => {
      try {
        const currentPage = await pdf.getPage(page);
        const result = await readLibraryPage(currentPage, libraryTextPageChars, signal);
        if (!signal.aborted) setText(result);
      } catch {
        if (!request.signal.aborted) setTextFailed(true);
      }
    })();
    const timedOut = () => {
      if (!request.signal.aborted) setTextFailed(true);
    };
    signal.addEventListener("abort", timedOut, { once: true });
    return () => request.abort();
  }, [page, pdf, showText, text, textFailed]);

  function position(event: PointerEvent<HTMLDivElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    const withinPage = (value: number) => Math.min(1, Math.max(0, value));
    return {
      left: withinPage((event.clientX - box.left) / box.width),
      top: withinPage((event.clientY - box.top) / box.height),
    };
  }

  function updateRegion(event: PointerEvent<HTMLDivElement>) {
    const start = pointer.current;
    if (!start || start.id !== event.pointerId) return false;
    const end = position(event);
    const selected = annotationRegion.safeParse({
      left: Math.min(start.left, end.left),
      top: Math.min(start.top, end.top),
      width: Math.abs(start.left - end.left),
      height: Math.abs(start.top - end.top),
    });
    if (selected.success) setRegion(selected.data);
    return selected.success;
  }

  function attachQuote(ask = false) {
    const selection = window.getSelection();
    const paragraph = transcript.current;
    const selectedText = selection?.toString() ?? "";
    if (!paragraph || !selection || !paragraph.contains(selection.anchorNode) ||
        !paragraph.contains(selection.focusNode) || !selectedText.trim() || selectedText.length > libraryContextQuoteChars) {
      setQuoteFailed(true);
      return;
    }
    setQuote(selectedText);
    setQuoteFailed(false);
    setAskSource(ask ? "text" : null);
  }

  const highlighted = preview ?? region;
  const context = askSource === "text" && quote ? { quote } : askSource === "region" && region ? { region } : null;
  const canTranslate = renderState === "ready" && translation;
  const paired = canTranslate && canTranslate.open;
  return (
    <>
      {renderState === "loading" && <p role="status">{tx("Rendering the original page…")}</p>}
      {renderState === "error" && <p role="alert">{tx("This PDF page could not be rendered.")}</p>}
      {canTranslate && (
        <div className="library-page-toolbar">
          <button type="button" className="text-button" aria-expanded={canTranslate.open}
            aria-controls={paired ? translationId : undefined}
            onClick={() => {
              canTranslate.setOpen(!canTranslate.open);
              if (!canTranslate.open) requestAnimationFrame(() => translationHeading.current?.focus());
            }}>{tx(canTranslate.open ? "Hide page translation" : "Show page translation")}</button>
        </div>
      )}
      <div className={paired ? "library-page-comparison" : undefined}>
        <figure
          ref={figure}
          tabIndex={-1}
          className="library-page-surface"
          aria-label={tx("Original page {0}", page)}
          hidden={renderState !== "ready"}
        >
          <div className="library-page-artwork">
            <div ref={surface} />
            {highlighted && (
              <div className="pdf-annotation-highlight" aria-hidden="true"
                style={{
                  left: highlighted.left * 100 + "%",
                  top: highlighted.top * 100 + "%",
                  width: highlighted.width * 100 + "%",
                  height: highlighted.height * 100 + "%",
                }} />
            )}
            {selecting && (
              <div className="pdf-annotation-picker" aria-hidden="true"
                onPointerDown={(event) => {
                  if (!event.isPrimary || event.button !== 0) return;
                  pointer.current = { id: event.pointerId, ...position(event) };
                  setRegion(null);
                  setPreview(null);
                  setAskSource(null);
                  event.currentTarget.setPointerCapture(event.pointerId);
                }}
                onPointerMove={updateRegion}
                onPointerCancel={() => {
                  pointer.current = null;
                  setRegion(null);
                  setSelecting(false);
                }}
                onPointerUp={(event) => {
                  if (updateRegion(event)) setSelecting(false);
                  pointer.current = null;
                }} />
            )}
          </div>
        </figure>
        {paired && revision && canTranslate && (
          <PdfPageTranslation revision={revision} pdf={pdf} page={page} pair={canTranslate.pair} onChange={canTranslate.setPair}
            heading={translationHeading} id={translationId} getOriginalCanvas={() => surface.current?.querySelector("canvas") ?? null} />
        )}
      </div>
      <details className="library-page-text" onToggle={(event) => setShowText(event.currentTarget.open)}>
        <summary>{tx("Page text")}</summary>
        {textFailed ? (
          <p role="alert">{tx("Page text could not be read.")}</p>
        ) : !text ? (
          <p role="status">{tx("Reading page text…")}</p>
        ) : (
          <>
            {text.value.trim() ? (
              <p ref={transcript} className="library-transcript">{text.value}</p>
            ) : (
              <p>{tx("This page has no selectable text.")}</p>
            )}
            {text.truncated && <p>{tx("Only the beginning of this page’s text is shown.")}</p>}
            {revisionId && text.value.trim() && (
              <>
                <div className="library-page-toolbar">
                  <button type="button" className="text-button"
                    onPointerDown={(event) => event.preventDefault()} onClick={() => attachQuote()}>
                    {tx("Use selected text in a note")}
                  </button>
                  <button type="button" className="text-button"
                    onPointerDown={(event) => event.preventDefault()} onClick={() => attachQuote(true)}>
                    {tx("Ask about selected text")}
                  </button>
                </div>
                {quoteFailed && <p role="status">{tx("Select up to 4,000 characters in the page text.")}</p>}
              </>
            )}
          </>
        )}
      </details>
      {revisionId && renderState === "ready" && (
        <PdfAnnotations
          revisionId={revisionId}
          page={page}
          quote={quote}
          region={region}
          selecting={selecting}
          onRegion={(selected) => {
            setRegion(selected);
            setAskSource(null);
            setPreview(null);
            setSelecting(false);
          }}
          onToggleSelection={() => {
            setPreview(null);
            if (askSource && typeof askSource === "object") setAskSource(null);
            setSelecting((active) => !active);
            surface.current?.scrollIntoView({ block: "nearest" });
          }}
          onPreview={(selected) => {
            setPreview(selected);
            setSelecting(false);
            surface.current?.scrollIntoView({ block: "nearest" });
          }}
          onClear={() => {
            setQuote("");
            setRegion(null);
            setAskSource(null);
            setPreview(null);
            setSelecting(false);
            setQuoteFailed(false);
          }}
        />
      )}
      {revisionId && renderState === "ready" && region && (
        <div className="library-page-toolbar">
          <button type="button" className="text-button" onClick={() => setAskSource("region")}>
            {tx("Ask about selected region")}
          </button>
          {visualMode && !selecting && (
            <button type="button" ref={visualAction} className="text-button"
              aria-expanded={Boolean(askSource && typeof askSource === "object")}
              onClick={() => {
                if (askSource && typeof askSource === "object") {
                  setAskSource(null);
                  return;
                }
                const canvas = surface.current?.querySelector("canvas");
                if (canvas) {
                  setPreview(null);
                  setAskSource({ canvas });
                }
              }}>{tx("Ask about region image")}</button>
          )}
        </div>
      )}
      {revisionId && context && (
        <PdfContextQuestion
          key={JSON.stringify(context)}
          pdf={pdf}
          revisionId={revisionId}
          page={page}
          selection={context}
          onShowPage={() => figure.current?.focus()}
        />
      )}
      {visualMode && revisionId && region && askSource && typeof askSource === "object" && (
        <PdfVisualQuestion
          key={JSON.stringify(region)}
          canvas={askSource.canvas}
          revisionId={revisionId}
          page={page}
          region={region}
          onClose={() => {
            setAskSource(null);
            visualAction.current?.focus();
          }}
          onShowRegion={(selected) => {
            setPreview(selected);
            figure.current?.focus();
          }}
        />
      )}
    </>
  );
}

type PdfSource =
  | { revision: LibraryRevision; page?: number }
  | { materialId: string; name: string; page: number; sha256: string };

export function PdfReader({ source }: { source: PdfSource }) {
  const tx = useText();
  const language = useContext(LanguageContext);
  const revision = "revision" in source ? source.revision : undefined;
  const revisionId = revision?.id;
  const materialId = "materialId" in source ? source.materialId : undefined;
  const mappedSha256 = "sha256" in source ? source.sha256 : undefined;
  const name = "revision" in source ? source.revision.name : source.name;
  const firstPage = source.page ?? 1;
  const [page, setPage] = useState(firstPage);
  const [loaded, setLoaded] = useState<{ pdf: PDFDocumentProxy; file: Blob } | null>(null);
  const [failed, setFailed] = useState(false);
  const [openAttempt, setOpenAttempt] = useState(0);
  const openRetry = useRef<HTMLButtonElement>(null);
  const focusAfterRetry = useRef(false);
  const [indexState, setIndexState] = useState<"working" | "ready" | "empty" | "partial" | "failed">(
    revision?.text_indexed ? revision.text_partial ? "partial" : "ready" : "working",
  );
  const [indexAttempt, setIndexAttempt] = useState(0);
  const [visualRevision, setVisualRevision] = useState<string>();
  const [translationOpen, setTranslationOpen] = useState(false);
  const [translationPair, setTranslationPair] = useState<TranslationLanguages>({
    source_language: "de", target_language: language === "de" ? "en" : language,
  });
  const downloadUrl = useRef("");

  useEffect(() => {
    if (!revisionId) return;
    const request = new AbortController();
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(10_000)]);
    void libraryJson<{ enabled: boolean }>("/visual-mode", { signal })
      .then(({ enabled }) => {
        if (!signal.aborted && enabled === true) setVisualRevision(revisionId);
      })
      .catch(() => undefined);
    return () => request.abort();
  }, [revisionId]);

  useEffect(() => {
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(45_000)]);
    let destroy: (() => Promise<void>) | undefined;

    void (async () => {
      try {
        const bytes = revision
          ? await readLibraryPdf(revision, signal)
          : await readMappedPdf(materialId!, mappedSha256!, signal);
        const { openLibraryPdf } = await import("./pdf");
        signal.throwIfAborted();
        const file = new Blob([bytes], { type: "application/pdf" });
        const task = openLibraryPdf(bytes);
        let destroying: Promise<void> | undefined;
        destroy = () => (destroying ??= task.destroy().catch(() => undefined));
        const stop = destroy;
        signal.addEventListener("abort", stop, { once: true });
        try {
          const pdf = await task.promise;
          signal.throwIfAborted();
          const limit = materialId ? mappedPdfMaxPages : libraryMaxPdfPages;
          if (pdf.numPages < firstPage || pdf.numPages > limit)
            throw new Error("PDF page count is outside the reader limit");
          focusAfterRetry.current = !!openRetry.current && document.activeElement === openRetry.current;
          setLoaded({ pdf, file });
        } finally {
          signal.removeEventListener("abort", stop);
        }
      } catch {
        await destroy?.();
        if (!controller.signal.aborted) {
          setLoaded(null);
          setFailed(true);
        }
      }
    })();
    return () => {
      controller.abort();
      void destroy?.();
    };
  }, [revision, materialId, mappedSha256, firstPage, openAttempt]);

  useEffect(() => () => {
    if (downloadUrl.current) URL.revokeObjectURL(downloadUrl.current);
  }, []);

  useEffect(() => {
    if (!revision || !loaded || (revision.text_indexed && !indexAttempt)) return;
    const request = new AbortController();
    setIndexState("working");
    void (async () => {
      try {
        const result = await saveLibraryTextIndex(revision.id, loaded.pdf, request.signal);
        if (!request.signal.aborted)
          setIndexState(result.partial ? "partial" : result.pages.length ? "ready" : "empty");
      } catch {
        if (!request.signal.aborted) setIndexState("failed");
      }
    })();
    return () => request.abort();
  }, [revision, loaded, indexAttempt]);

  if (failed || (!loaded && revision && openAttempt > 0)) return (
    <>
      {failed ? <p role="alert">
        {materialId
          ? tx("The mapped original could not be verified. Check the connected folder and retry.")
          : tx("The original PDF could not be opened.")}
      </p> : <p role="status">{tx("Opening the original PDF…")}</p>}
      {revision && <button type="button" className="text-button" ref={openRetry} aria-disabled={!failed} onClick={() => {
        if (!failed) return;
        setFailed(false);
        setOpenAttempt(attempt => attempt + 1);
      }}>{tx("Retry")}</button>}
    </>
  );
  if (!loaded) return <p role="status">{tx("Opening the original PDF…")}</p>;

  function download(file: Blob) {
    if (downloadUrl.current) URL.revokeObjectURL(downloadUrl.current);
    const url = URL.createObjectURL(file);
    downloadUrl.current = url;
    const link = document.createElement("a");
    link.href = url;
    link.download = /\.pdf$/i.test(name) ? name : name + ".pdf";
    link.click();
  }

  return (
    <>
      <div className="library-page-toolbar">
        <p role="status">{tx("Page {0} of {1}", page, loaded.pdf.numPages)}</p>
        <button type="button" className="text-button" onClick={() => download(loaded.file)} ref={button => {
          if (button && focusAfterRetry.current) {
            focusAfterRetry.current = false;
            if (document.activeElement === document.body) button.focus();
          }
        }}>
          {tx("Download original PDF")}
        </button>
      </div>
      <PageControls index={page} count={loaded.pdf.numPages} onChange={setPage} />
      {revision && (
        <div className="library-page-toolbar">
          <p role="status">{tx(
            indexState === "working" ? "Indexing selectable PDF text…" :
            indexState === "failed" ? "PDF text could not be indexed." :
            indexState === "partial" ? "The PDF text index is partial." :
            indexState === "empty" ? "No selectable text was found." :
            "PDF text indexing finished.",
          )}</p>
          {(indexState === "partial" || indexState === "failed") && (
            <button type="button" className="text-button" onClick={() => setIndexAttempt((value) => value + 1)}>
              {tx("Retry text indexing")}
            </button>
          )}
        </div>
      )}
      <PdfPage key={page} pdf={loaded.pdf} page={page} revision={revision}
        visualMode={Boolean(revisionId && visualRevision === revisionId)}
        translation={revisionId ? { open: translationOpen, pair: translationPair, setOpen: setTranslationOpen, setPair: setTranslationPair }
          : undefined} />
    </>
  );
}

export function MaterialReader({
  materialId,
  initialPage,
  initialIndex,
  mapped,
}: {
  materialId: string;
  initialPage?: number | null;
  initialIndex?: number;
  mapped?: { name: string; sha256: string };
}) {
  const tx = useText();
  const [index, setIndex] = useState<number>();
  const [mappedPage, setMappedPage] = useState<number | null>(null);
  const citedIndex = index === undefined ? initialIndex : undefined;
  const query = index === undefined && citedIndex === undefined && initialPage !== undefined
    ? "original_page=" + (initialPage ?? "text")
    : "index=" + (index ?? citedIndex ?? 1);
  const [result, setResult] = useState<{ query: string; value: LibraryMaterialPage } | null>(null);
  const [failedQuery, setFailedQuery] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)]);
    void libraryJson<LibraryMaterialPage>(
      "/materials/" + encodeURIComponent(materialId) + "/pages?" + query,
      { signal },
    ).then((value) => {
      if (!signal.aborted) {
        if (citedIndex !== undefined && (value.index !== citedIndex || (initialPage !== undefined && value.page.page !== initialPage))) {
          setFailedQuery(query);
          return;
        }
        setResult({ query, value });
        setFailedQuery("");
      }
    }).catch(() => {
      if (!controller.signal.aborted) setFailedQuery(query);
    });
    return () => controller.abort();
  }, [query, materialId, citedIndex, initialPage]);

  const current = result?.query === query ? result.value : null;
  if (mappedPage !== null && mapped) return (
    <>
      <button type="button" className="text-button" onClick={() => setMappedPage(null)}>
        {tx("Back to saved text")}
      </button>
      <PdfReader source={{ materialId, page: mappedPage, ...mapped }} />
    </>
  );

  return (
    <>
      {result && (
        <PageControls
          index={index ?? result.value.index}
          count={result.value.page_count}
          onChange={setIndex}
        />
      )}
      {failedQuery === query ? (
        <p role="alert">{tx("The saved text could not be opened.")}</p>
      ) : current ? (
        <div className="library-page-text">
          <h3>
            {current.page.page === null ? tx("Saved excerpt") : tx("Text from original page {0}", current.page.page)}
          </h3>
          {current.page.ocr && <p className="muted">{tx("OCR text · check against the original")}</p>}
          {mapped && current.page.page !== null && (
            <button type="button" className="text-button"
              onClick={() => setMappedPage(current.page.page)}>
              {tx("Open mapped original")}
            </button>
          )}
          <p className="library-transcript">{current.page.text}</p>
        </div>
      ) : (
        <p role="status">{tx("Opening saved text…")}</p>
      )}
    </>
  );
}
