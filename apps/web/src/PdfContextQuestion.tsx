import { useContext, useEffect, useRef, useState, type FormEvent } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import type { AnnotationRegion } from "../../../packages/core/annotations";
import type {
  LibraryContextAnswer,
  LibraryContextEvidence,
  LibraryContextQuestion,
} from "../../../packages/core/library-context";
import { LibraryHttpError, libraryJson } from "./libraryClient";
import { readLibraryRegion } from "./libraryRegion";
import { LanguageContext, useText } from "./text";

export function PdfContextQuestion({ pdf, revisionId, page, selection, onShowPage }: {
  pdf: PDFDocumentProxy;
  revisionId: string;
  page: number;
  selection: { quote: string } | { region: AnnotationRegion };
  onShowPage: () => void;
}) {
  const tx = useText();
  const language = useContext(LanguageContext);
  const selectedText = "quote" in selection ? selection.quote : undefined;
  const region = "region" in selection ? selection.region : undefined;
  const heading = useRef<HTMLHeadingElement>(null);
  const request = useRef<AbortController | null>(null);
  const [regionQuotes, setRegionQuotes] = useState<string[] | null>(null);
  const [regionError, setRegionError] = useState(false);
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState<LibraryContextAnswer | null>(null);
  const [problem, setProblem] = useState<"local-model" | "request" | null>(null);
  const [asking, setAsking] = useState(false);

  useEffect(() => {
    heading.current?.focus();
    return () => {
      request.current?.abort();
      request.current = null;
    };
  }, []);

  useEffect(() => {
    if (!region) return;
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)]);
    void pdf.getPage(page)
      .then((original) => readLibraryRegion(original, region, signal))
      .then((quotes) => {
        signal.throwIfAborted();
        setRegionQuotes(quotes);
      })
      .catch(() => {
        if (!controller.signal.aborted) setRegionError(true);
      });
    return () => controller.abort();
  }, [page, pdf, region]);

  const evidence: LibraryContextEvidence | null = selectedText
    ? { kind: "text", quotes: [selectedText] }
    : region && regionQuotes?.length ? { kind: "region", region, quotes: regionQuotes } : null;

  async function ask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!evidence || !question.trim() || request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setAsking(true);
    setAnswer(null);
    setProblem(null);
    const input: LibraryContextQuestion = { question: question.trim(), language, page, evidence };
    try {
      const result = await libraryJson<LibraryContextAnswer>(
        "/revisions/" + encodeURIComponent(revisionId) + "/ask",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(input),
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(95_000)]),
        },
      );
      if (!controller.signal.aborted) setAnswer(result);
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
    <section className="pdf-context-question" aria-label={tx("Question about this selection")}>
      <h3 ref={heading} tabIndex={-1}>{tx("Question about this selection")}</h3>
      {region && !regionQuotes && !regionError && <p role="status">{tx("Reading text in this region…")}</p>}
      {regionError && <p role="alert">{tx("Text in this region could not be read.")}</p>}
      {regionQuotes?.length === 0 && <p role="status">{tx("This region contains no selectable text for the local assistant.")}</p>}
      {evidence && (
        <>
          <blockquote>{evidence.quotes.join("\n")}</blockquote>
          <form onSubmit={(event) => void ask(event)}>
            <label>
              {tx("Your question")}
              <textarea value={question} maxLength={2000} rows={2} onChange={(event) => setQuestion(event.currentTarget.value)} />
            </label>
            <div className="library-page-toolbar">
              <button type="submit" className="secondary" disabled={asking || !question.trim()}>
                {tx("Ask local AI")}
              </button>
              {asking && <button type="button" className="text-button" onClick={() => {
                request.current?.abort();
                request.current = null;
                setAsking(false);
              }}>{tx("Cancel question")}</button>}
            </div>
          </form>
        </>
      )}
      {asking && <p role="status">{tx("Waiting for the local assistant…")}</p>}
      {problem && <p role="alert">{tx(problem === "local-model"
        ? "Start Ollama with cloud features disabled and install the configured model."
        : "An answer could not be verified. Try asking again.")}</p>}
      {answer && !answer.supported && (
        <p role="status">{tx(answer.reason === "selection_not_indexed"
          ? "This selection is unavailable in the PDF text index."
          : "The selection does not contain enough evidence for an answer.")}</p>
      )}
      {answer?.supported && (
        <div aria-live="polite">
          <p>{answer.answer}</p>
          <ul className="library-list">
            {answer.citations.map((citation, index) => (
              <li key={index}>
                <button type="button" onClick={onShowPage}>
                  <strong>[{citation.id}] {citation.name}</strong>
                  <span>{tx("Original page {0}", citation.page)}</span>
                  <span>{citation.quote}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
