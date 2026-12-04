import { useEffect, useRef, useState } from "react";
import {
  exerciseGuidanceInput,
  exerciseGuidanceResult,
  type ExerciseGuidanceInput,
  type ExerciseGuidanceResult,
} from "../../../packages/core/exercise-guidance";
import type { ExerciseEvidence, ExerciseMatchInput } from "../../../packages/core/exercise-tutor";
import { readBoundedText } from "../../../packages/core/ndjson";
import { useText } from "./text";

type Stage = ExerciseGuidanceInput["stage"];
type Failure = { stage: Stage; kind: "stale" | "unavailable" | "request" };

const stageTitles: Record<Stage, string> = {
  first_hint: "First hint", next_hint: "Next hint", worked: "Worked explanation", feedback: "Feedback on your attempt",
};
const stages = ["first_hint", "next_hint", "worked", "feedback"] as const;
const guidanceActions = [
  ["first_hint", "Get first hint"], ["next_hint", "Get next hint"], ["worked", "Show worked explanation"],
] as const;

class GuidanceHttpError extends Error {
  constructor(readonly status: number) {
    super("Exercise guidance request failed");
  }
}

async function requestGuidance(input: ExerciseGuidanceInput, signal: AbortSignal) {
  const response = await fetch("/api/tutor/guide", {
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
    throw new GuidanceHttpError(response.status);
  }
  let json = "";
  await readBoundedText(response, 128 * 1024, signal, (value) => { json += value; }, new TextDecoder("utf-8", { fatal: true }));
  signal.throwIfAborted();
  const result = exerciseGuidanceResult.parse(JSON.parse(json));
  if (result.supported) {
    const { evidence } = result;
    const { source } = input;
    if (evidence.document_id !== source.document_id || evidence.revision_id !== source.revision_id ||
        evidence.page !== source.page || evidence.saved_index !== source.saved_index || evidence.quote !== source.quote)
      throw new Error("Guidance source changed");
  }
  return result;
}

export function ExerciseGuidance({ input, source, language, refreshMatches, openEvidence }: {
  input: ExerciseMatchInput;
  source: ExerciseEvidence;
  language: ExerciseGuidanceInput["language"];
  refreshMatches: () => void;
  openEvidence: (source: ExerciseEvidence) => void;
}) {
  const tx = useText();
  const heading = useRef<HTMLHeadingElement>(null);
  const active = useRef<AbortController | null>(null);
  const [pending, setPending] = useState<Stage | null>(null);
  const [attempt, setAttempt] = useState("");
  const [replies, setReplies] = useState<Partial<Record<Stage, ExerciseGuidanceResult>>>({});
  const [failure, setFailure] = useState<Failure | null>(null);

  useEffect(() => () => {
    active.current?.abort();
    active.current = null;
  }, []);

  function stop() {
    active.current?.abort();
    active.current = null;
    setPending(null);
  }

  function clearReply(stage: Stage) {
    setReplies((previous) => {
      const current = { ...previous };
      delete current[stage];
      if (stage === "first_hint") delete current.next_hint;
      return current;
    });
  }

  async function guide(stage: Stage) {
    if (active.current || failure?.kind === "stale" || (stage === "next_hint" && !replies.first_hint?.supported)) return;
    const body: ExerciseGuidanceInput = { ...input, source, language, stage, ...(stage === "feedback" && { attempt }) };
    if (!exerciseGuidanceInput.safeParse(body).success) return;
    const request = new AbortController();
    active.current = request;
    setPending(stage);
    setFailure(null);
    clearReply(stage);
    try {
      const result = await requestGuidance(body, AbortSignal.any([request.signal, AbortSignal.timeout(95_000)]));
      if (active.current === request) setReplies((previous) => ({ ...previous, [stage]: result }));
    } catch (error) {
      if (active.current !== request) return;
      const status = error instanceof GuidanceHttpError ? error.status : 0;
      if (status === 409) {
        setReplies({});
        setFailure({ stage, kind: "stale" });
      } else setFailure({ stage, kind: status === 503 ? "unavailable" : "request" });
    } finally {
      if (active.current === request) {
        active.current = null;
        setPending(null);
      }
    }
  }

  const verified = Object.values(replies).findLast((reply) => reply.supported);
  return (
    <section className="exercise-guidance" aria-label={tx("Local exercise guidance")}>
      <h3 ref={heading} tabIndex={-1}>{tx("Local exercise guidance")}</h3>
      {failure?.kind === "stale" ? (
        <>
          <p role="alert" className="alert error">{tx("This exercise source changed. Match the exercise again before requesting guidance.")}</p>
          <button type="button" className="secondary" onClick={refreshMatches}>{tx("Refresh exercise matches")}</button>
        </>
      ) : (
        <>
          <div className="field-row exercise-guidance-actions">
            {guidanceActions.map(([stage, label]) => (
              <button key={stage} type="button" className="secondary"
                disabled={pending !== null || (stage === "next_hint" && !replies.first_hint?.supported)}
                onClick={() => void guide(stage)}>{tx(label)}</button>
            ))}
          </div>
          <form onSubmit={(event) => { event.preventDefault(); void guide("feedback"); }}>
            <label>
              {tx("Your attempt")}
              <textarea rows={3} maxLength={2000} required value={attempt} onChange={(event) => {
                stop();
                setAttempt(event.currentTarget.value);
                clearReply("feedback");
                setFailure(null);
              }} />
            </label>
            <button type="submit" className="secondary" disabled={pending !== null || !attempt.trim()}>
              {tx("Get feedback")}
            </button>
          </form>
          {pending && (
            <div className="field-row exercise-guidance-actions">
              <p role="status">{tx("Preparing local exercise guidance…")}</p>
              <button type="button" className="text-button" autoFocus onClick={() => {
                stop();
                heading.current?.focus();
              }}>{tx("Stop waiting for guidance")}</button>
            </div>
          )}
          {failure && (
            <div className="exercise-guidance-result">
              <p role="alert" className="alert error">{tx(failure.kind === "unavailable"
                ? "Local AI is not ready. Start Ollama with cloud features disabled and install the configured model."
                : "Local guidance could not be verified. Try again.")}</p>
              <button type="button" className="secondary" onClick={() => void guide(failure.stage)}>{tx("Retry guidance")}</button>
            </div>
          )}
          <div className="exercise-guidance-result" aria-live="polite">
            {stages.map((stage) => {
              const reply = replies[stage];
              return reply && <div key={stage}>
                <h4>{tx(stageTitles[stage])}</h4>
                <p className="library-transcript">{reply.supported ? reply.answer : tx("The selected excerpt does not support this guidance.")}</p>
              </div>;
            })}
            {verified?.supported && (
              <div className="exercise-guidance-source">
                <blockquote>
                  <p className="library-transcript">{verified.evidence.quote}</p>
                  <cite>[1] {verified.evidence.name}{verified.evidence.page === null
                    ? tx(" · Pasted text") : tx(" · Page {0}", verified.evidence.page)}</cite>
                </blockquote>
                {verified.evidence.ocr && <p className="warning-text">{tx("OCR-derived text · check the original page, especially formulas and handwriting.")}</p>}
                <button type="button" className="text-button" onClick={() => openEvidence(verified.evidence)}>
                  {tx("Read guidance source")}
                </button>
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
}
