import { useContext, useEffect, useRef, useState, type FormEvent } from "react";
import type { AnnotationRegion } from "../../../packages/core/annotations";
import {
  libraryVisualPngBytes,
  libraryVisualRegionSide,
  type LibraryVisualAnswer,
  type LibraryVisualQuestion,
} from "../../../packages/core/library-visual";
import { LibraryHttpError, libraryJson } from "./libraryClient";
import { LanguageContext, useText } from "./text";

const pngPrefix = "data:image/png;base64,";

async function previewCrop(source: HTMLCanvasElement, region: AnnotationRegion, signal: AbortSignal) {
  // Round inward so exported pixels stay within the selection on the rendered page.
  const left = Math.ceil(region.left * source.width);
  const top = Math.ceil(region.top * source.height);
  const width = Math.floor((region.left + region.width) * source.width) - left;
  const height = Math.floor((region.top + region.height) * source.height) - top;
  if (width < 1 || height < 1) throw new Error("Invalid image crop");

  // Isolate those pixels before scaling so resampling cannot use adjacent page content.
  const selected = document.createElement("canvas");
  selected.width = width;
  selected.height = height;
  const sourceContext = source.getContext("2d");
  const selectionContext = selected.getContext("2d");
  const crop = document.createElement("canvas");
  const context = crop.getContext("2d");
  if (!sourceContext || !selectionContext || !context) throw new Error("Image preview is unavailable");
  selectionContext.putImageData(sourceContext.getImageData(left, top, width, height), 0, 0);

  let scale = Math.min(1, libraryVisualRegionSide / Math.max(width, height));
  for (let attempt = 0; attempt < 8; attempt++) {
    signal.throwIfAborted();
    crop.width = Math.max(1, Math.floor(width * scale));
    crop.height = Math.max(1, Math.floor(height * scale));
    context.drawImage(selected, 0, 0, crop.width, crop.height);
    const png = await new Promise<Blob | null>((resolve) => crop.toBlob(resolve, "image/png"));
    signal.throwIfAborted();
    if (!png || png.type !== "image/png") throw new Error("Could not encode the image crop");
    if (png.size <= libraryVisualPngBytes) {
      const data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error("Could not read the image crop"));
        reader.readAsDataURL(png);
      });
      signal.throwIfAborted();
      if (!data.startsWith(pngPrefix)) throw new Error("Invalid image preview");
      return data;
    }
    scale *= 0.75;
  }
  throw new Error("Image crop exceeds the size limit");
}

export function PdfVisualQuestion({ canvas, revisionId, page, region, onClose, onShowRegion }: {
  canvas: HTMLCanvasElement;
  revisionId: string;
  page: number;
  region: AnnotationRegion;
  onClose: () => void;
  onShowRegion: (region: AnnotationRegion) => void;
}) {
  const tx = useText();
  const language = useContext(LanguageContext);
  const heading = useRef<HTMLHeadingElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const request = useRef<AbortController | null>(null);
  const [crop, setCrop] = useState("");
  const [cropReady, setCropReady] = useState(false);
  const [cropFailed, setCropFailed] = useState(false);
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState<LibraryVisualAnswer | null>(null);
  const [problem, setProblem] = useState<"local-model" | "request" | null>(null);
  const [asking, setAsking] = useState(false);

  useEffect(() => {
    heading.current?.focus();
    const preview = new AbortController();
    void previewCrop(canvas, region, preview.signal)
      .then((data) => {
        if (!preview.signal.aborted) setCrop(data);
      })
      .catch(() => {
        if (!preview.signal.aborted) setCropFailed(true);
      });
    return () => {
      preview.abort();
      request.current?.abort();
      request.current = null;
    };
  }, [canvas, region]);

  async function ask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!cropReady || !question.trim() || request.current) return;
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(95_000)]);
    request.current = controller;
    setAsking(true);
    setAnswer(null);
    setProblem(null);
    const payload: LibraryVisualQuestion = {
      question: question.trim(), language, page, region, png_base64: crop.slice(pngPrefix.length),
    };
    try {
      const result = await libraryJson<LibraryVisualAnswer>(
        "/revisions/" + encodeURIComponent(revisionId) + "/ask-image", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
          signal,
        },
      );
      signal.throwIfAborted();
      if (result.supported) {
        const citation = result.citation;
        if (typeof result.answer !== "string" || !result.answer.trim() || !citation ||
            citation.id !== "1" || citation.revision_id !== revisionId || citation.page !== page ||
            typeof citation.name !== "string" || !citation.region ||
            citation.region.left !== region.left || citation.region.top !== region.top ||
            citation.region.width !== region.width || citation.region.height !== region.height)
          throw new Error("Invalid region citation");
      } else if (result.supported !== false || result.answer !== "" || result.citation !== null) {
        throw new Error("Invalid visual answer");
      }
      setAnswer(result);
    } catch (error) {
      if (!controller.signal.aborted) setProblem(
        error instanceof LibraryHttpError && error.status === 503 ? "local-model" : "request",
      );
    } finally {
      if (request.current === controller) {
        request.current = null;
        setAsking(false);
      }
    }
  }

  return (
    <section className="pdf-context-question" aria-label={tx("Question about this image crop")}>
      <div className="library-page-toolbar">
        <h3 ref={heading} tabIndex={-1}>{tx("Question about this image crop")}</h3>
        <button type="button" className="text-button" onClick={onClose}>{tx("Close image question")}</button>
      </div>
      {!crop && !cropFailed && <p role="status">{tx("Preparing the image preview…")}</p>}
      {cropFailed && <p role="alert">{tx("This image crop could not be prepared. Select another region and try again.")}</p>}
      {crop && !cropFailed && (
        <>
          <img src={crop} alt={tx("Preview of the selected region")} style={{ maxWidth: "100%", height: "auto" }}
            onLoad={() => setCropReady(true)} onError={() => setCropFailed(true)} />
          <p>{tx("Submitting sends this image crop to the local vision model.")}</p>
          <form onSubmit={(event) => void ask(event)}>
            <label>
              {tx("Your question")}
              <textarea ref={input} value={question} maxLength={2000} rows={2}
                onChange={(event) => setQuestion(event.currentTarget.value)} />
            </label>
            <div className="library-page-toolbar">
              <button type="submit" className="secondary" disabled={!cropReady || asking || !question.trim()}>
                {tx("Ask local AI with this image")}
              </button>
              {asking && <button type="button" className="text-button" onClick={() => {
                request.current?.abort();
                request.current = null;
                setAsking(false);
                input.current?.focus();
              }}>{tx("Cancel question")}</button>}
            </div>
          </form>
        </>
      )}
      {asking && <p role="status">{tx("Waiting for the local assistant…")}</p>}
      {problem && <p role="alert">{tx(problem === "local-model"
        ? "Start Ollama with cloud features disabled and install the configured model."
        : "The image question failed. Try asking again.")}</p>}
      {answer && !answer.supported && (
        <p role="status">{tx("The local vision model could not answer from this image crop.")}</p>
      )}
      {answer?.supported && (
        <div aria-live="polite">
          <h4>{tx("Visual interpretation")}</h4>
          <p>{tx("The model can misread images. Check the cited region on the original page.")}</p>
          <p>{answer.answer}</p>
          <ul className="library-list">
            <li>
              <button type="button" onClick={() => onShowRegion(answer.citation.region)}>
                <strong>[{answer.citation.id}] {answer.citation.name}</strong>
                <span>{tx("Show cited region on original page {0}", answer.citation.page)}</span>
              </button>
            </li>
          </ul>
        </div>
      )}
    </section>
  );
}
