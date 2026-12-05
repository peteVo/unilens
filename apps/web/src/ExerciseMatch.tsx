import { useEffect, useId, useRef, useState } from "react";
import {
  exerciseMatchInput,
  exerciseMatchResult,
  type ExerciseEvidence,
  type ExerciseMatchInput,
  type ExerciseMatchResult,
} from "../../../packages/core/exercise-tutor";
import type { ExerciseGuidanceInput } from "../../../packages/core/exercise-guidance";
import { readBoundedText } from "../../../packages/core/ndjson";
import { ExerciseGuidance } from "./ExerciseGuidance";
import type { LibraryCitation } from "./Library";
import type { StudyDraft } from "./StudyEditor";
import { useText } from "./text";

const messages = {
  matched: "Relevant course excerpts found.",
  ambiguous: "Several sources match. Compare the excerpts to see which applies.",
  unsupported: "No saved course excerpts match this exercise.",
};

async function findExerciseMatches(input: ExerciseMatchInput, signal: AbortSignal) {
  const response = await fetch("/api/tutor/match", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
    cache: "no-store",
    credentials: "same-origin",
    redirect: "error",
    signal,
  });
  if (!response.ok) {
    void response.body?.cancel().catch(() => undefined);
    throw new Error("Exercise matching failed");
  }
  let json = "";
  await readBoundedText(response, 256 * 1024, signal, (value) => { json += value; }, new TextDecoder("utf-8", { fatal: true }));
  signal.throwIfAborted();
  return exerciseMatchResult.parse(JSON.parse(json));
}

export function ExerciseMatch({ courseId, language, openCitation, openStudy }: {
  courseId: string;
  language: ExerciseGuidanceInput["language"];
  openCitation: (citation: LibraryCitation) => void;
  openStudy: (draft: StudyDraft) => void;
}) {
  const tx = useText();
  const active = useRef<AbortController | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const sourceGroup = useId();
  const [exercise, setExercise] = useState("");
  const [result, setResult] = useState<ExerciseMatchResult | null>(null);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const [selectedSource, setSelectedSource] = useState<number | null>(null);

  useEffect(() => () => {
    active.current?.abort();
    active.current = null;
  }, []);

  const input: ExerciseMatchInput = { course_id: courseId, exercise };
  const canMatch = exerciseMatchInput.safeParse(input).success;
  const source = selectedSource === null ? undefined : result?.evidence[selectedSource];

  function openEvidence(evidence: ExerciseEvidence) {
    openCitation({ documentId: evidence.document_id, revisionId: evidence.revision_id,
      page: evidence.page, savedIndex: evidence.saved_index });
  }

  function cancelMatch() {
    active.current?.abort();
    active.current = null;
    setPending(false);
  }

  async function match() {
    if (!canMatch || active.current) return;
    const request = new AbortController();
    active.current = request;
    setPending(true);
    setFailed(false);
    setResult(null);
    setSelectedSource(null);
    try {
      const matches = await findExerciseMatches(input, AbortSignal.any([request.signal, AbortSignal.timeout(15_000)]));
      if (active.current === request) {
        setResult(matches);
        if (matches.status === "matched") setSelectedSource(0);
      }
    } catch {
      if (active.current === request) setFailed(true);
    } finally {
      if (active.current === request) {
        active.current = null;
        setPending(false);
      }
    }
  }

  return (
    <>
      <form onSubmit={(event) => { event.preventDefault(); void match(); }}>
        <label>
          {tx("Exercise text")}
          <textarea ref={inputRef} rows={3} maxLength={2000} required value={exercise} onChange={(event) => {
            cancelMatch();
            setExercise(event.currentTarget.value);
            setResult(null);
            setSelectedSource(null);
            setFailed(false);
          }} />
        </label>
        <div className="field-row">
          <button type="submit" className="secondary" disabled={pending || !canMatch}>
            {tx(failed ? "Retry matching" : "Find matching course material")}
          </button>
          {pending && <button type="button" className="text-button" autoFocus onClick={() => {
            cancelMatch();
            inputRef.current?.focus();
          }}>{tx("Cancel matching")}</button>}
        </div>
      </form>
      {failed && <p role="alert" className="alert error">{tx("Course material could not be matched. Try again.")}</p>}
      <div className="exercise-match-results" aria-live="polite">
        {pending && <p>{tx("Looking for matching course material…")}</p>}
        {result && (
          <>
            <p>{tx(messages[result.status])}</p>
            {result.partial && <p className="warning-text">{tx("The match covers only part of this module’s saved material.")}</p>}
            {result.evidence.length > 0 && (
              <fieldset className="exercise-guidance-choices">
                <legend>{tx("Choose a source for guidance")}</legend>
                <ul className="exercise-match-evidence">
                  {result.evidence.map((evidence, index) => {
                    const quoteId = `${sourceGroup}-${index}`;
                    return <li key={`${evidence.document_id}/${evidence.revision_id}/${evidence.saved_index}/${evidence.page}/${index}`}>
                      <blockquote>
                        <p id={quoteId} className="library-transcript">{evidence.quote}</p>
                        <cite>{evidence.name}{evidence.page === null ? tx(" · Pasted text") : tx(" · Page {0}", evidence.page)}</cite>
                      </blockquote>
                      <p className="small muted">{tx("Matched terms")} <span>{evidence.matched_terms.join(" · ")}</span></p>
                      {evidence.ocr && <p className="warning-text">{tx("OCR-derived text · check the original page, especially formulas and handwriting.")}</p>}
                      <div className="field-row exercise-guidance-actions">
                        <label className="exercise-guidance-choice">
                          <input type="radio" name={sourceGroup} aria-describedby={quoteId} checked={selectedSource === index}
                            onChange={() => setSelectedSource(index)} />
                          {tx("Use this excerpt for guidance")}
                        </label>
                        <button type="button" className="text-button" onClick={() => openEvidence(evidence)}>
                          {tx(evidence.page === null ? "Read cited excerpt" : "Read cited page")}
                        </button>
                      </div>
                    </li>;
                  })}
                </ul>
              </fieldset>
            )}
          </>
        )}
      </div>
      {source && <>
        <button type="button" className="secondary" onClick={() => openStudy({ courseId, source, prompt: exercise })}>
          {tx("Create study card")}
        </button>
        <ExerciseGuidance key={`${selectedSource}/${language}`} input={input} source={source} language={language}
          refreshMatches={() => void match()} openEvidence={openEvidence} />
      </>}
    </>
  );
}
