import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { z } from "zod";
import type { PDFDocumentProxy } from "pdfjs-dist";
import type { LibraryRevision } from "../../../packages/core/library";
import {
  libraryTranslationOutputChars,
  type LibraryPageTranslation,
  type LibraryTranslationLanguage,
  type LibraryTranslationRequest,
} from "../../../packages/core/library-translation";
import { LibraryHttpError, libraryJson } from "./libraryClient";
import { PdfDocumentTranslation } from "./PdfDocumentTranslation";
import { PdfScanTranslation } from "./PdfScanTranslation";
import { PdfTranslationExport } from "./PdfTranslationExport";
import { useText } from "./text";

export type TranslationLanguages = Pick<LibraryTranslationRequest, "source_language" | "target_language">;

const languageNames: Record<LibraryTranslationLanguage, string> = {
  en: "English", de: "German", vi: "Vietnamese",
};
const language = z.enum(["en", "de", "vi"]);
const translationResponse = z.object({
  page: z.number().int().positive(), source_language: language, target_language: language,
}).and(z.discriminatedUnion("status", [
  z.object({
    status: z.literal("ready"),
    text: z.string().min(1).max(libraryTranslationOutputChars),
    partial: z.boolean(), preserved: z.boolean(), uncertain: z.boolean(), ocr: z.literal(true).optional(),
  }),
  z.object({ status: z.enum(["untranslated", "unavailable", "stale", "running", "failed"]) }),
]));

type View = LibraryPageTranslation
  | { status: "loading" | "requesting" | "stopped" | "load-error" }
  | { status: "request-error"; message: string };

const statusMessage = {
  loading: "Checking for a saved translation…",
  requesting: "Translating this page locally…",
  stopped: "Stopped waiting. Check for a saved translation before retrying.",
  "load-error": "The saved translation could not be checked.",
  untranslated: "There is no saved translation for this page.",
  unavailable: "Selectable text for this page is unavailable.",
  stale: "The saved translation is out of date. Translate the current page text again.",
  running: "A translation for this page is running.",
  failed: "This page could not be translated.",
};

async function requestTranslation(revisionId: string, input: LibraryTranslationRequest, method: "GET" | "POST", signal: AbortSignal) {
  const { page, source_language, target_language } = input;
  const base = "/revisions/" + encodeURIComponent(revisionId) + "/translation";
  const query = new URLSearchParams({ page: String(page), source_language, target_language });
  const response = await libraryJson<unknown>(method === "POST" ? base : base + "?" + query, method === "POST" ? {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
    signal,
  } : { signal });
  signal.throwIfAborted();
  const result: LibraryPageTranslation = translationResponse.parse(response);
  if (result.page !== page || result.source_language !== source_language || result.target_language !== target_language)
    throw new Error("Translation context changed");
  return result;
}

function TranslationResult({ revision, pdf, page, source_language, target_language, getOriginalCanvas }: LibraryTranslationRequest & {
  revision: LibraryRevision;
  pdf: PDFDocumentProxy;
  getOriginalCanvas: () => HTMLCanvasElement | null;
}) {
  const tx = useText();
  const [view, setView] = useState<View>({ status: "loading" });
  const active = useRef<AbortController | null>(null);
  const checkAction = useRef<HTMLButtonElement>(null);
  const translateAction = useRef<HTMLButtonElement>(null);
  const focusAfterOcr = useRef(false);
  const abort = useCallback(() => {
    active.current?.abort();
    active.current = null;
  }, []);
  const run = useCallback(async (method: "GET" | "POST") => {
    if (active.current) return;
    const request = new AbortController();
    const posting = method === "POST";
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(posting ? 95_000 : 15_000)]);
    active.current = request;
    setView({ status: posting ? "requesting" : "loading" });
    const input: LibraryTranslationRequest = { page, source_language, target_language };
    try {
      const result = await requestTranslation(revision.id, input, method, signal);
      if (active.current === request) setView(result);
    } catch (error) {
      if (active.current !== request) return;
      if (!posting) setView({ status: "load-error" });
      else {
        const status = error instanceof LibraryHttpError ? error.status : 0;
        setView({ status: "request-error", message: status === 503
          ? "Local AI is not ready. Start Ollama with cloud features disabled and install the configured model."
          : status === 409
            ? "Another translation is running or this account has reached its translation limit."
            : "This page could not be translated.",
        });
      }
    } finally {
      if (active.current === request) active.current = null;
    }
  }, [page, revision.id, source_language, target_language]);

  useEffect(() => {
    void run("GET");
    return abort;
  }, [run, abort]);

  useEffect(() => {
    if (!focusAfterOcr.current || view.status === "loading") return;
    focusAfterOcr.current = false;
    (translateAction.current ?? checkAction.current)?.focus();
  }, [view.status]);

  function notices(result: Extract<LibraryPageTranslation, { status: "ready" }>) {
    if (!result.partial && !result.uncertain && !result.preserved && !result.ocr) return null;
    return (
      <ul className="library-translation-notes">
        {result.ocr && <li>{tx("OCR text · check against the original")}</li>}
        {result.partial && <li>{tx("This translation covers only part of the original page.")}</li>}
        {result.uncertain && <li>{tx("Some of the translation is uncertain. Check the original page.")}</li>}
        {result.preserved && <li>{tx("Some source text or notation was preserved.")}</li>}
      </ul>
    );
  }

  if (view.status === "ready") return (
    <>
      <p className="library-transcript" lang={target_language}>{view.text}</p>
      {notices(view)}
      <PdfTranslationExport revision={revision} pdf={pdf} originalPage={page}
        languagePair={tx("{0} to {1}", tx(languageNames[source_language]), tx(languageNames[target_language]))}
        readTranslation={(page, signal) =>
          requestTranslation(revision.id, { page, source_language, target_language }, "GET", signal)}
        renderNotices={notices} />
    </>
  );

  const { status } = view;
  const translate = status === "untranslated" || status === "stale" || status === "failed" || status === "request-error";
  const check = status === "unavailable" || status === "running" || status === "load-error" || status === "stopped";
  return (
    <>
      <p role={status === "request-error" || status === "load-error" || status === "failed" ? "alert" : "status"}>
        {tx(status === "request-error" ? view.message : statusMessage[status])}
      </p>
      {translate && <button type="button" className="secondary" ref={translateAction} onClick={() => void run("POST")}>
        {tx(status === "failed" || status === "request-error" ? "Retry translation" : "Translate page")}
      </button>}
      {check && <button type="button" className="secondary" ref={checkAction} onClick={() => void run("GET")}>
        {tx("Check translation status")}
      </button>}
      {status === "unavailable" && <PdfScanTranslation revisionId={revision.id} pdf={pdf} page={page}
        getOriginalCanvas={getOriginalCanvas} refreshTranslation={() => {
          focusAfterOcr.current = true;
          void run("GET");
        }} />}
      {status === "requesting" && <button type="button" className="text-button" autoFocus onClick={() => {
        abort();
        setView({ status: "stopped" });
        requestAnimationFrame(() => checkAction.current?.focus());
      }}>{tx("Stop waiting for translation")}</button>}
    </>
  );
}

export function PdfPageTranslation({ revision, pdf, page, pair, onChange, heading, id, getOriginalCanvas }: {
  revision: LibraryRevision;
  pdf: PDFDocumentProxy;
  page: number;
  pair: TranslationLanguages;
  onChange: (pair: TranslationLanguages) => void;
  heading: RefObject<HTMLHeadingElement | null>;
  id: string;
  getOriginalCanvas: () => HTMLCanvasElement | null;
}) {
  const tx = useText();
  const [batchVersion, setBatchVersion] = useState(0);
  return (
    <section className="library-translation-panel" id={id} aria-labelledby={`${id}-heading`}>
      <h3 id={`${id}-heading`} tabIndex={-1} ref={heading}>{tx("Page {0} translation", page)}</h3>
      <div className="library-translation-languages">
        {(["source_language", "target_language"] as const).map((field) => (
          <label key={field}>
            {tx(field === "source_language" ? "Source language" : "Target language")}
            <select value={pair[field]} onChange={(event) => onChange({ ...pair, [field]: language.parse(event.currentTarget.value) })}>
              {language.options.map((value) => <option key={value} value={value}>{tx(languageNames[value])}</option>)}
            </select>
          </label>
        ))}
      </div>
      <div className="library-translation-content" aria-live="polite">
        {pair.source_language === pair.target_language
          ? <p>{tx("Choose different source and target languages.")}</p>
          : (
            <>
              <TranslationResult key={`${revision.id}/${page}/${pair.source_language}/${pair.target_language}/${batchVersion}`}
                revision={revision} pdf={pdf} page={page} getOriginalCanvas={getOriginalCanvas} {...pair} />
              <PdfDocumentTranslation
                revision={revision}
                source_language={pair.source_language}
                target_language={pair.target_language}
                onBatchComplete={() => setBatchVersion((v) => v + 1)}
              />
            </>
          )}
      </div>
    </section>
  );
}
