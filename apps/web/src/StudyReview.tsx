import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  studyHistory, studyReviewResult, type StudyCard, type StudyHistory, type StudyReviewInput,
  type StudyReviewResult,
} from "../../../packages/core/study";
import { isLeechCard } from "../../../packages/core/study-schedule";
import { fetchStudy, formatStudyDay, StudyRequestError } from "./StudyClient";
import { useLocale, useText } from "./text";

export function StudyReview({ card, onReviewed, onClose, onRefresh }: {
  card: StudyCard;
  onReviewed: (card: StudyCard) => void;
  onClose: () => void;
  onRefresh: () => void;
}) {
  const tx = useText();
  const locale = useLocale();
  const heading = useRef<HTMLHeadingElement>(null);
  const answer = useRef<HTMLParagraphElement>(null);
  const feedback = useRef<HTMLDivElement>(null);
  const pendingRequest = useRef<AbortController | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [choice, setChoice] = useState(-1);
  const [submission, setSubmission] = useState<StudyReviewInput | null>(null);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<"stale" | "retry" | null>(null);
  const [result, setResult] = useState<StudyReviewResult | null>(null);

  useEffect(() => {
    heading.current?.focus();
    return () => pendingRequest.current?.abort();
  }, []);

  // When an activated control disappears, land on readable text, not a grade
  // or another action. Never pull focus back from a control the reader chose.
  useLayoutEffect(() => {
    if (revealed && document.activeElement === document.body) answer.current?.focus();
  }, [revealed]);
  useLayoutEffect(() => {
    if (submission && document.activeElement === document.body) feedback.current?.focus();
  }, [submission, pending]);

  async function submit(input: StudyReviewInput) {
    if (pendingRequest.current || result) return;
    const request = new AbortController();
    pendingRequest.current = request;
    setPending(true);
    setFailure(null);
    setSubmission(input);
    try {
      const saved = await fetchStudy(`/cards/${card.id}/reviews`, studyReviewResult, {
        signal: AbortSignal.any([request.signal, AbortSignal.timeout(20_000)]), method: "POST", body: input,
      });
      if (saved.review.id !== input.id || saved.review.card_id !== card.id || saved.card.id !== card.id || saved.card.course_id !== card.course_id)
        throw new Error("Review response identity mismatch");
      setResult(saved);
      onReviewed(saved.card);
    } catch (error) {
      if (!request.signal.aborted) setFailure(error instanceof StudyRequestError && [404, 409].includes(error.status) ? "stale" : "retry");
    } finally {
      if (pendingRequest.current === request) {
        pendingRequest.current = null;
        if (!request.signal.aborted) setPending(false);
      }
    }
  }

  function review(response: StudyReviewInput["response"]) {
    const input = { id: crypto.randomUUID(), expected_version: card.version, response };
    void submit(input);
  }

  const content = card.content;
  return (
    <section className="study-panel">
      <h2 tabIndex={-1} ref={heading}>{tx(content.kind === "quiz" ? "Review quiz question" : "Review flashcard")}</h2>
      <p className="library-transcript">{content.prompt}</p>
      {content.kind === "flashcard" && (revealed ? (
        <p ref={answer} tabIndex={-1} className="library-transcript">{content.answer}</p>
      ) : <button type="button" className="secondary" onClick={() => setRevealed(true)}>{tx("Reveal answer")}</button>)}
      {content.kind === "quiz" && (
        <fieldset className="study-choice-list" disabled={submission !== null}>
          <legend>{tx("Choose your answer")}</legend>
          {content.choices.map((option, index) => (
            <label key={option}>
              <input type="radio" name={`study-choice-${card.id}`} checked={choice === index} onChange={() => setChoice(index)} />
              <span>{option}</span>
            </label>
          ))}
        </fieldset>
      )}
      {submission === null && (
        <div className="field-row study-buttons">
          {content.kind === "quiz" ? (
            <button type="button" className="primary" disabled={choice < 0} onClick={() => review({ kind: "quiz", choice })}>{tx("Check answer")}</button>
          ) : revealed && <>
            <button type="button" className="secondary" onClick={() => review({ kind: "flashcard", outcome: "again", grade: "again" })}>{tx("Review again")}</button>
            <button type="button" className="secondary" onClick={() => review({ kind: "flashcard", outcome: "remembered", grade: "hard" })}>{tx("Hard")}</button>
            <button type="button" className="primary" onClick={() => review({ kind: "flashcard", outcome: "remembered", grade: "good" })}>{tx("Remembered")}</button>
            <button type="button" className="secondary" onClick={() => review({ kind: "flashcard", outcome: "remembered", grade: "easy" })}>{tx("Easy")}</button>
          </>}
        </div>
      )}
      {submission && (
        <div ref={feedback} tabIndex={-1} role={failure ? "alert" : "status"} className={failure ? "warning-text" : undefined}>
          {pending && tx("Saving review…")}
          {failure === "stale" && tx("This card changed. Reload your study cards before continuing.")}
          {failure === "retry" && tx("The review could not be confirmed. Retry to check the same review.")}
          {result && <>
            {content.kind === "quiz" && <>
              <p><strong>{tx(result.review.outcome === "remembered" ? "Correct answer" : "Incorrect answer")}</strong></p>
              <p>{tx("Correct choice · {0}", content.choices[content.correct_choice])}</p>
              {content.explanation && <p className="library-transcript">{content.explanation}</p>}
            </>}
            <p>{tx("Next review · {0}", formatStudyDay(result.review.due_day, locale))}</p>
          </>}
        </div>
      )}
      {failure === "stale" &&
        <button type="button" className="secondary" onClick={onRefresh}>{tx("Reload study cards")}</button>}
      {failure === "retry" && submission &&
        <button type="button" className="secondary" onClick={() => void submit(submission)}>{tx("Retry review")}</button>}
      <button type="button" className="text-button" disabled={pending} onClick={onClose}>{tx("Close review")}</button>
    </section>
  );
}

export function StudyReviewHistory({ card, onClose }: { card: StudyCard; onClose: () => void }) {
  const tx = useText();
  const locale = useLocale();
  const heading = useRef<HTMLHeadingElement>(null);
  const [history, setHistory] = useState<StudyHistory | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => { heading.current?.focus(); }, []);
  useEffect(() => {
    const request = new AbortController();
    void fetchStudy(`/cards/${card.id}/reviews`, studyHistory, {
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(15_000)]),
    }).then((saved) => {
      if (saved.reviews.some(({ card_id }) => card_id !== card.id)) throw new Error("History response identity mismatch");
      setHistory(saved);
      setFailed(false);
    }).catch(() => {
      if (!request.signal.aborted) setFailed(true);
    });
    return () => request.abort();
  }, [card.id, attempt]);
  return (
    <section className="study-panel">
      <h2 tabIndex={-1} ref={heading}>{tx("Review history")}</h2>
      <p className="library-transcript">{card.content.prompt}</p>
      {failed ? <>
        <p role="alert" className="warning-text">{tx("Review history could not be loaded.")}</p>
        <button type="button" className="secondary" onClick={() => { setFailed(false); setAttempt((value) => value + 1); }}>{tx("Retry")}</button>
      </> : !history ? (
        <p role="status">{tx("Loading review history…")}</p>
      ) : history.reviews.length === 0 ? (
        <p>{tx("No reviews yet.")}</p>
      ) : (
        <>
          {isLeechCard(history.reviews) && (
            <p role="status" className="warning-text">{tx("Repeatedly missed — consider editing or splitting this card.")}</p>
          )}
          <ul className="study-history">
            {history.reviews.map((review) => (
              <li key={review.id}>
                <time dateTime={review.review_day}>{formatStudyDay(review.review_day, locale)}</time>
                <span>{tx(review.outcome === "remembered" ? "Remembered" : "Review again")}</span>
                <span>{tx("Next review · {0}", formatStudyDay(review.due_day, locale))}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      <button type="button" className="text-button" onClick={onClose}>{tx("Close history")}</button>
    </section>
  );
}
