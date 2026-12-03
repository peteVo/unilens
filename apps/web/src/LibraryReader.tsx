import { useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import { libraryMaxPdfPages, mappedPdfMaxPages } from "../../../packages/core/library";
import type {
  LibraryMaterialPage,
  LibraryRevision,
} from "../../../packages/core/library";
import { libraryJson, readLibraryPdf, readMappedPdf } from "./libraryClient";
import { useText } from "./text";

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
  return (
    <div className="library-page-controls">
      <button
        type="button"
        className="secondary"
        disabled={index <= 1}
        onClick={() => onChange(index - 1)}
      >
        {tx("Previous page")}
      </button>
      <label>
        {tx("Go to page")}
        <select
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
        onClick={() => onChange(index + 1)}
      >
        {tx("Next page")}
      </button>
    </div>
  );
}

function PdfPage({ pdf, page }: { pdf: PDFDocumentProxy; page: number }) {
  const tx = useText();
  const surface = useRef<HTMLDivElement>(null);
  const [renderState, setRenderState] = useState<"loading" | "ready" | "error">("loading");
  const [showText, setShowText] = useState(false);
  const [text, setText] = useState<{ value: string; truncated: boolean } | null>(null);
  const [textFailed, setTextFailed] = useState(false);

  useEffect(() => {
    let active = true;
    let render: RenderTask | undefined;
    const timeout = window.setTimeout(() => {
      active = false;
      render?.cancel();
      setRenderState("error");
    }, 20_000);
    void (async () => {
      try {
        const original = await pdf.getPage(page);
        if (!active) return;
        const dimensions = original.getViewport({ scale: 1 });
        const largestSide = Math.max(dimensions.width, dimensions.height);
        if (!Number.isFinite(largestSide) || largestSide <= 0)
          throw new Error("Invalid page size");

        const viewport = original.getViewport({ scale: Math.min(2, 2048 / largestSide) });
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.ceil(viewport.width));
        canvas.height = Math.max(1, Math.ceil(viewport.height));
        canvas.setAttribute("aria-hidden", "true");
        // Paint appearances on the canvas without an HTML annotation or scripting layer.
        render = original.render({ canvas, viewport });
        await render.promise;
        if (active) {
          surface.current?.replaceChildren(canvas);
          setRenderState("ready");
        }
      } catch {
        if (active) setRenderState("error");
      } finally {
        window.clearTimeout(timeout);
      }
    })();
    return () => {
      active = false;
      window.clearTimeout(timeout);
      render?.cancel();
    };
  }, [page, pdf]);

  useEffect(() => {
    if (!showText || text || textFailed) return;
    let active = true;
    let stream: ReadableStreamDefaultReader<{
      items: ({ str: string; hasEOL: boolean } | { type: string })[];
    }> | undefined;
    const timeout = window.setTimeout(() => {
      active = false;
      void stream?.cancel().catch(() => undefined);
      setTextFailed(true);
    }, 15_000);
    void (async () => {
      try {
        const currentPage = await pdf.getPage(page);
        if (!active) return;
        stream = currentPage.streamTextContent().getReader();
        const limit = 50_000;
        let value = "";
        while (active && value.length <= limit) {
          const content = await stream.read();
          if (content.done) break;
          for (const item of content.value.items) {
            if ("str" in item) value += item.str + (item.hasEOL ? "\n" : " ");
            if (value.length > limit) break;
          }
        }
        if (active) setText({ value: value.slice(0, limit), truncated: value.length > limit });
      } catch {
        if (active) setTextFailed(true);
      } finally {
        window.clearTimeout(timeout);
        void stream?.cancel().catch(() => undefined);
      }
    })();
    return () => {
      active = false;
      window.clearTimeout(timeout);
      void stream?.cancel().catch(() => undefined);
    };
  }, [page, pdf, showText, text, textFailed]);

  return (
    <>
      {renderState === "loading" && <p role="status">{tx("Rendering the original page…")}</p>}
      {renderState === "error" && <p role="alert">{tx("This PDF page could not be rendered.")}</p>}
      <figure
        className="library-page-surface"
        aria-label={tx("Original page {0}", page)}
        hidden={renderState !== "ready"}
      >
        <div ref={surface} />
      </figure>
      <details className="library-page-text" onToggle={(event) => setShowText(event.currentTarget.open)}>
        <summary>{tx("Page text")}</summary>
        {textFailed ? (
          <p role="alert">{tx("Page text could not be read.")}</p>
        ) : !text ? (
          <p role="status">{tx("Reading page text…")}</p>
        ) : (
          <>
            {text.value.trim() ? (
              <p className="library-transcript">{text.value}</p>
            ) : (
              <p>{tx("This page has no selectable text.")}</p>
            )}
            {text.truncated && <p>{tx("Only the beginning of this page’s text is shown.")}</p>}
          </>
        )}
      </details>
    </>
  );
}

type PdfSource =
  | { revision: LibraryRevision }
  | { materialId: string; name: string; page: number; sha256: string };

export function PdfReader({ source }: { source: PdfSource }) {
  const tx = useText();
  const revision = "revision" in source ? source.revision : undefined;
  const materialId = "materialId" in source ? source.materialId : undefined;
  const mappedSha256 = "sha256" in source ? source.sha256 : undefined;
  const name = "revision" in source ? source.revision.name : source.name;
  const firstPage = "page" in source ? source.page : 1;
  const [page, setPage] = useState(firstPage);
  const [loaded, setLoaded] = useState<{ pdf: PDFDocumentProxy; file: Blob } | null>(null);
  const [failed, setFailed] = useState(false);
  const downloadUrl = useRef("");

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
          setLoaded({ pdf, file });
        } finally {
          signal.removeEventListener("abort", stop);
        }
      } catch {
        await destroy?.();
        if (!controller.signal.aborted) setFailed(true);
      }
    })();
    return () => {
      controller.abort();
      void destroy?.();
    };
  }, [revision, materialId, mappedSha256, firstPage]);

  useEffect(() => () => {
    if (downloadUrl.current) URL.revokeObjectURL(downloadUrl.current);
  }, []);

  if (failed) return (
    <p role="alert">
      {materialId
        ? tx("The mapped original could not be verified. Check the connected folder and retry.")
        : tx("The original PDF could not be opened.")}
    </p>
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
        <button type="button" className="text-button" onClick={() => download(loaded.file)}>
          {tx("Download original PDF")}
        </button>
      </div>
      <PageControls index={page} count={loaded.pdf.numPages} onChange={setPage} />
      <PdfPage key={page} pdf={loaded.pdf} page={page} />
    </>
  );
}

export function MaterialReader({
  materialId,
  initialPage,
  mapped,
}: {
  materialId: string;
  initialPage?: number | null;
  mapped?: { name: string; sha256: string };
}) {
  const tx = useText();
  const [index, setIndex] = useState<number>();
  const [mappedPage, setMappedPage] = useState<number | null>(null);
  const query = index === undefined && initialPage !== undefined
    ? "original_page=" + (initialPage ?? "text")
    : "index=" + (index ?? 1);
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
        setResult({ query, value });
        setFailedQuery("");
      }
    }).catch(() => {
      if (!controller.signal.aborted) setFailedQuery(query);
    });
    return () => controller.abort();
  }, [query, materialId]);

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
