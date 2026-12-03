import { useCallback, useEffect, useRef, useState } from "react";
import { z } from "zod";
import type { CourseAnswer } from "../../../packages/core/materials";
import type {
  ExternalCourseConsent,
  ExternalCourseInput,
  ExternalCourseReview,
} from "../../../packages/core/external-course";
import { readBoundedText } from "../../../packages/core/ndjson";
import { useText } from "./text";

const reviewSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("unsupported") }),
  z.object({
    kind: z.literal("review"),
    ticket: z.string().min(1),
    expires_at: z.iso.datetime(),
    question: z.string().min(1).max(2000),
    excerpts: z.array(z.object({
      id: z.string().min(1), text: z.string().min(1), name: z.string(),
      page: z.number().int().positive().nullable(),
    })).min(1).max(8),
  }),
]);
const staleReview = "This review is no longer valid. Preview again before sending.";

type ReviewState =
  | { kind: "previewing" | "unsupported" | "sending" }
  | { kind: "review"; review: Extract<ExternalCourseReview, { kind: "review" }> }
  | { kind: "problem"; message: string };

class ExternalCourseError extends Error {
  constructor(readonly status: number) {
    super("External course request failed");
  }
}

async function externalCourseRequest<T>(
  action: "status" | "preview" | "ask",
  signal: AbortSignal,
  input?: ExternalCourseInput | ExternalCourseConsent,
) {
  const response = await fetch("/api/assistant/external/" + action, {
    method: input ? "POST" : "GET",
    headers: input ? { "Content-Type": "application/json" } : undefined,
    body: input ? JSON.stringify(input) : undefined,
    credentials: "same-origin",
    cache: "no-store",
    redirect: "error",
    signal,
  });
  if (!response.ok) {
    void response.body?.cancel().catch(() => undefined);
    throw new ExternalCourseError(response.status);
  }
  let json = "";
  await readBoundedText(response, 512 * 1024, signal, (value) => { json += value; }, new TextDecoder("utf-8", { fatal: true }));
  signal.throwIfAborted();
  return JSON.parse(json) as T;
}

export function useExternalCourseReview(signedIn: boolean, onAnswer: (answer: CourseAnswer) => void) {
  const [enabled, setEnabled] = useState(false);
  const [state, setState] = useState<ReviewState | null>(null);
  const active = useRef<AbortController | null>(null);
  const pendingReview = useRef<{ input: ExternalCourseInput; ticket: string; expiresAt: number } | null>(null);
  const abort = useCallback(() => {
    pendingReview.current = null;
    active.current?.abort();
    active.current = null;
  }, []);
  const dismiss = useCallback(() => {
    abort();
    setState(null);
  }, [abort]);

  useEffect(() => () => abort(), [abort]);
  useEffect(() => {
    setEnabled(false);
    if (!signedIn) {
      dismiss();
      return;
    }
    const request = new AbortController();
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(10_000)]);
    void externalCourseRequest<{ enabled: boolean }>("status", signal).then(({ enabled }) => {
      if (!signal.aborted) setEnabled(enabled === true);
    }).catch(() => undefined);
    return () => request.abort();
  }, [signedIn, dismiss]);

  async function preview(input: ExternalCourseInput) {
    if (!enabled || active.current) return;
    pendingReview.current = null;
    const request = new AbortController();
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(15_000)]);
    active.current = request;
    setState({ kind: "previewing" });
    try {
      const review = reviewSchema.parse(await externalCourseRequest("preview", signal, input));
      signal.throwIfAborted();
      if (active.current !== request) return;
      if (review.kind === "review") {
        pendingReview.current = {
          input: { ...input, question: review.question },
          ticket: review.ticket,
          expiresAt: Date.parse(review.expires_at),
        };
        setState({ kind: "review", review });
      } else setState({ kind: "unsupported" });
    } catch {
      if (active.current === request)
        setState({ kind: "problem", message: "Could not prepare an OpenAI review. Try previewing again." });
    } finally {
      if (active.current === request) active.current = null;
    }
  }

  async function send() {
    const approved = pendingReview.current;
    if (!enabled || active.current || state?.kind !== "review" || !approved || approved.ticket !== state.review.ticket) return;
    const { input, ticket, expiresAt } = approved;
    pendingReview.current = null;
    if (expiresAt <= Date.now()) {
      setState({ kind: "problem", message: staleReview });
      return;
    }
    const request = new AbortController();
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(95_000)]);
    active.current = request;
    setState({ kind: "sending" });
    try {
      const payload: ExternalCourseConsent = { ...input, ticket, consent: true };
      const result = await externalCourseRequest<CourseAnswer>("ask", signal, payload);
      signal.throwIfAborted();
      if (active.current === request) {
        setState(null);
        onAnswer(result);
      }
    } catch (error) {
      if (active.current === request) {
        const status = error instanceof ExternalCourseError ? error.status : 0;
        setState({ kind: "problem", message: status === 409 ? staleReview : status === 429
          ? "OpenAI request limit reached. Try again later."
          : "OpenAI did not return an answer. Preview again before sending another request." });
      }
    } finally {
      if (active.current === request) active.current = null;
    }
  }

  return { enabled, state, preview, send, dismiss };
}

export function ExternalCourseReviewPanel({ state, send, dismiss }: {
  state: ReviewState;
  send: () => void;
  dismiss: () => void;
}) {
  const tx = useText();
  const heading = useRef<HTMLHeadingElement>(null);
  const dismissButton = useRef<HTMLButtonElement>(null);
  useEffect(() => { heading.current?.focus(); }, []);
  useEffect(() => {
    if (state.kind === "sending") dismissButton.current?.focus();
  }, [state.kind]);

  return (
    <section className="assistant-answer" aria-label={tx("Review an OpenAI question")}>
      <h3 ref={heading} tabIndex={-1}>{tx("Review an OpenAI question")}</h3>
      {state.kind === "previewing" && <p role="status">{tx("Preparing the review on this device…")}</p>}
      {state.kind === "unsupported" && <p role="status">{tx("No course excerpts match this question.")}</p>}
      {state.kind === "problem" && <p role="alert" className="alert error">{tx(state.message)}</p>}
      {state.kind === "sending" && <p role="status">{tx("Waiting for OpenAI…")}</p>}
      {state.kind === "review" && (
        <>
          <p>{tx("If you send this request, OpenAI will receive the exact question and excerpt text shown below. OpenAI’s API policies apply, and your API account may be charged.")}</p>
          <h4>{tx("Question to send")}</h4>
          <p className="answer-text">{state.review.question}</p>
          <h4>{tx("Excerpts to send")}</h4>
          {state.review.excerpts.map((excerpt) => (
            <blockquote key={excerpt.id}>
              <p className="answer-text">{excerpt.text}</p>
              <cite>
                [{excerpt.id}] {excerpt.name}
                {excerpt.page === null ? tx(" · Pasted text") : tx(" · Page {0}", excerpt.page)}
              </cite>
            </blockquote>
          ))}
        </>
      )}
      <div className="field-row">
        {state.kind === "review" && (
          <button type="button" className="primary" onClick={send}>{tx("Send question and excerpts to OpenAI")}</button>
        )}
        <button type="button" className="text-button" ref={dismissButton} onClick={dismiss}>
          {tx(state.kind === "sending" ? "Stop waiting for OpenAI" : "Dismiss OpenAI review")}
        </button>
      </div>
    </section>
  );
}
