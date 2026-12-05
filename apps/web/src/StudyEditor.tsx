import { useEffect, useRef, useState } from "react";
import type { LibraryPageEvidence } from "../../../packages/core/library-evidence";
import { studyContent, type StudyCard } from "../../../packages/core/study";
import type { z } from "zod";
import { useText } from "./text";

export type StudyDraft = {
  courseId: string;
  source: LibraryPageEvidence;
  prompt: string;
};

type StudyContent = z.infer<typeof studyContent>;

export function StudyEditor({ draft, card, pending, onCancel, onSave }: {
  draft: StudyDraft;
  card?: StudyCard;
  pending: boolean;
  onCancel: () => void;
  onSave: (content: StudyContent) => void;
}) {
  const tx = useText();
  const heading = useRef<HTMLHeadingElement>(null);
  const current = card?.content;
  const [kind, setKind] = useState<StudyContent["kind"]>(current?.kind ?? "flashcard");
  const [topic, setTopic] = useState(current?.topic ?? "");
  const [prompt, setPrompt] = useState(current?.prompt ?? draft.prompt.trim().slice(0, 1500).replace(/[\uD800-\uDBFF]$/, ""));
  const [answer, setAnswer] = useState(current?.kind === "flashcard" ? current.answer : "");
  const [choices, setChoices] = useState(() => Array.from({ length: 4 }, (_, index) =>
    current?.kind === "quiz" ? current.choices[index] ?? "" : "",
  ));
  const [correct, setCorrect] = useState(current?.kind === "quiz" ? current.correct_choice : -1);
  const [explanation, setExplanation] = useState(current?.kind === "quiz" ? current.explanation : "");
  const [invalid, setInvalid] = useState(false);
  const choicesWithSlots = choices.flatMap((choice, index) => choice.trim() ? [{ choice: choice.trim(), index }] : []);
  useEffect(() => { heading.current?.focus(); }, []);

  function updateChoice(index: number, value: string) {
    setChoices((previous) => previous.map((choice, slot) => slot === index ? value : choice));
    if (!value.trim() && correct === index) setCorrect(-1);
  }

  return (
    <section className="study-panel">
      <h2 tabIndex={-1} ref={heading}>{tx(card ? "Edit study card" : "New study card")}</h2>
      <blockquote>
        <p className="library-transcript">{draft.source.quote}</p>
        <cite>{draft.source.name}{draft.source.page === null ? tx(" · Pasted text") : tx(" · Page {0}", draft.source.page)}</cite>
      </blockquote>
      {draft.source.ocr && <p className="warning-text">{tx("OCR-derived text · check the original page, especially formulas and handwriting.")}</p>}
      <form className="study-form" onSubmit={(event) => {
        event.preventDefault();
        const result = studyContent.safeParse(kind === "flashcard" ? { kind, topic, prompt, answer } : {
          kind, topic, prompt, explanation,
          choices: choicesWithSlots.map(({ choice }) => choice),
          correct_choice: choicesWithSlots.findIndex(({ index }) => index === correct),
        });
        setInvalid(!result.success);
        if (result.success) onSave(result.data);
      }}>
        <label>{tx("Card type")}
          <select value={kind} onChange={(event) => setKind(event.target.value === "quiz" ? "quiz" : "flashcard")}>
            <option value="flashcard">{tx("Flashcard")}</option>
            <option value="quiz">{tx("Quiz question")}</option>
          </select>
        </label>
        <label>{tx("Study topic")}<input value={topic} maxLength={80} required onChange={(event) => setTopic(event.target.value)} /></label>
        <label>{tx("Study prompt")}<textarea value={prompt} maxLength={1500} required rows={3} onChange={(event) => setPrompt(event.target.value)} /></label>
        {kind === "flashcard" ? (
          <label>{tx("Answer")}<textarea value={answer} maxLength={1500} required rows={3} onChange={(event) => setAnswer(event.target.value)} /></label>
        ) : (
          <fieldset className="study-form">
            <legend>{tx("Quiz answers")}</legend>
            {choices.map((choice, index) => (
              <label key={index}>{tx("Choice {0}", index + 1)}
                <input value={choice} maxLength={400} onChange={(event) => updateChoice(index, event.target.value)} />
              </label>
            ))}
            <label>{tx("Correct choice")}
              <select value={correct} onChange={(event) => setCorrect(Number(event.target.value))}>
                <option value={-1}>{tx("Choose the correct answer")}</option>
                {choicesWithSlots.map(({ choice, index }) => <option key={index} value={index}>{choice}</option>)}
              </select>
            </label>
            <label>{tx("Explanation (optional)")}
              <textarea value={explanation} maxLength={1500} rows={2} onChange={(event) => setExplanation(event.target.value)} />
            </label>
          </fieldset>
        )}
        {invalid && <p role="alert" className="warning-text">{tx(kind === "quiz"
          ? "Enter a topic, a prompt, at least two different choices and one correct choice."
          : "Enter a topic, a prompt and an answer.")}</p>}
        <div className="field-row study-buttons">
          <button type="submit" className="primary" disabled={pending}>{tx("Save study card")}</button>
          <button type="button" className="text-button" disabled={pending} onClick={onCancel}>{tx("Cancel")}</button>
        </div>
      </form>
    </section>
  );
}
