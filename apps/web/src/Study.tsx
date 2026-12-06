import { useEffect, useRef, useState } from "react";
import { berlinDay, type Course } from "../../../packages/core/index";
import {
  studyCard, studyWorkspace, type StudyCard, type StudyCreateInput, type StudyEditInput, type StudyWorkspace,
} from "../../../packages/core/study";
import type { LibraryCitation } from "./Library";
import { fetchStudy, formatStudyDay, StudyRequestError } from "./StudyClient";
import { StudyEditor, type StudyDraft } from "./StudyEditor";
import { StudyMastery } from "./StudyMastery";
import { StudyReview, StudyReviewHistory } from "./StudyReview";
import { StudyStudio } from "./StudyStudio";
import { useLocale, useText } from "./text";

const filters = [["due", "Due for review"], ["active", "Active cards"], ["archived", "Archived cards"]] as const;
type CardFilter = (typeof filters)[number][0];
type StudyPanel = { kind: "review" | "edit" | "history"; card: StudyCard } | { kind: "create" };

type StudyProps = {
  courses: Course[];
  draft?: StudyDraft;
  openPractice: () => void;
  openCitation: (courseId: string, citation: LibraryCitation) => void;
};

export function Study({ courses, draft, openPractice, openCitation }: StudyProps) {
  const tx = useText();
  const [courseId, setCourseId] = useState(draft?.courseId ?? courses[0]?.id ?? "");
  const [creation, setCreation] = useState(draft);
  return (
    <div className="study-layout">
      <label className="study-module">
        {tx("Study module")}
        <select value={courseId} onChange={(event) => { setCourseId(event.target.value); setCreation(undefined); }}>
          <option value="">{tx("Choose a module")}</option>
          {courses.map((course) => <option key={course.id} value={course.id}>{course.name}</option>)}
        </select>
      </label>
      {courses.some(({ id }) => id === courseId) ? (
        <CourseStudy key={courseId} courseId={courseId} draft={creation?.courseId === courseId ? creation : undefined}
          onDraftClosed={() => setCreation(undefined)} openPractice={openPractice}
          openCitation={(citation) => openCitation(courseId, citation)} />
      ) : <p>{tx("Choose a module to study its cards.")}</p>}
    </div>
  );
}

function CourseStudy({ courseId, draft, onDraftClosed, openPractice, openCitation }: {
  courseId: string;
  draft?: StudyDraft;
  onDraftClosed: () => void;
  openPractice: () => void;
  openCitation: (citation: LibraryCitation) => void;
}) {
  const tx = useText();
  const locale = useLocale();
  const [workspace, setWorkspace] = useState<StudyWorkspace | null>(null);
  const [filter, setFilter] = useState<CardFilter>("due");
  const [panel, setPanel] = useState<StudyPanel | null>(draft ? { kind: "create" } : null);
  const [reload, setReload] = useState(0);
  const [changes, setChanges] = useState(0);
  const [loadFailed, setLoadFailed] = useState(false);
  const [failure, setFailure] = useState<"stale" | "write" | null>(null);
  const [pending, setPending] = useState(false);
  const request = useRef<AbortController | null>(null);
  const listHeading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    void fetchStudy(`?course_id=${encodeURIComponent(courseId)}`, studyWorkspace, {
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(20_000)]),
    }).then((value) => {
      if (value.cards.some((card) => card.course_id !== courseId)) throw new Error("Study response course mismatch");
      setWorkspace(value);
      setChanges((count) => count + 1);
    }).catch(() => {
      if (!controller.signal.aborted) setLoadFailed(true);
    });
    return () => controller.abort();
  }, [courseId, reload]);
  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    if (!workspace?.today) return;
    function checkDate() {
      if (document.visibilityState === "visible" && berlinDay(new Date()) !== workspace?.today)
        setReload((count) => count + 1);
    }
    const timer = setInterval(checkDate, 60_000);
    document.addEventListener("visibilitychange", checkDate);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", checkDate); };
  }, [workspace?.today]);

  function updateCard(card: StudyCard) {
    setWorkspace((previous) => previous ? {
      ...previous, cards: [card, ...previous.cards.filter(({ id }) => id !== card.id)],
    } : previous);
    setChanges((count) => count + 1);
  }

  function closePanel() {
    if (panel?.kind === "create") onDraftClosed();
    setPanel(null);
    requestAnimationFrame(() => listHeading.current?.focus());
  }

  function refreshWorkspace() {
    closePanel();
    setFailure(null);
    setLoadFailed(false);
    setWorkspace(null);
    setReload((count) => count + 1);
  }

  async function save(path: string, method: "POST" | "PATCH", body: StudyCreateInput | StudyEditInput | {
    expected_version: number; archived: boolean;
  }, existingId?: string) {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setPending(true);
    setFailure(null);
    try {
      const saved = await fetchStudy(path, studyCard, {
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(20_000)]), method, body,
      });
      if (saved.course_id !== courseId || (existingId && saved.id !== existingId)) throw new Error("Study response identity mismatch");
      updateCard(saved);
      closePanel();
    } catch (error) {
      if (!controller.signal.aborted) setFailure(error instanceof StudyRequestError && [404, 409].includes(error.status) && existingId ? "stale" : "write");
    } finally {
      if (request.current === controller) {
        request.current = null;
        if (!controller.signal.aborted) setPending(false);
      }
    }
  }

  if (loadFailed) return (
    <div>
      <p role="alert" className="warning-text">{tx("Study cards could not be loaded.")}</p>
      <button type="button" className="secondary" onClick={() => { setLoadFailed(false); setReload((count) => count + 1); }}>{tx("Retry")}</button>
    </div>
  );
  if (!workspace) return <p role="status">{tx("Loading study cards…")}</p>;

  const cards = workspace.cards.filter(({ archived, due_day }) =>
    filter === "archived" ? archived : !archived && (filter === "active" || due_day <= workspace.today),
  ).sort((left, right) => left.due_day.localeCompare(right.due_day) || left.created_at.localeCompare(right.created_at));
  const editorCard = panel?.kind === "edit" ? panel.card : undefined;
  const editorDraft = editorCard ? { courseId, source: editorCard.source, prompt: editorCard.content.prompt }
    : panel?.kind === "create" ? draft : undefined;
  return (
    <>
      {failure && <div role="alert" className="alert error">
        {tx(failure === "stale" ? "This card changed. Reload your study cards before continuing." : "The study card could not be saved. Check its source and try again.")}
        {failure === "stale" && <button type="button" className="text-button" onClick={refreshWorkspace}>{tx("Reload study cards")}</button>}
      </div>}
      {editorDraft && (
        <StudyEditor key={editorCard?.id ?? "create"} card={editorCard} draft={editorDraft} pending={pending}
          onCancel={closePanel} onSave={(content) => {
            if (editorCard) void save(`/cards/${editorCard.id}`, "PATCH", {
              expected_version: editorCard.version, source: editorDraft.source, content,
            }, editorCard.id);
            else void save("/cards", "POST", { course_id: courseId, source: editorDraft.source, content });
          }} />
      )}
      {panel?.kind === "review" && <StudyReview key={panel.card.id} card={panel.card} onReviewed={updateCard}
        onClose={closePanel} onRefresh={refreshWorkspace} />}
      {panel?.kind === "history" && <StudyReviewHistory key={panel.card.id} card={panel.card} onClose={closePanel} />}
      <section className="study-panel">
        <h2 tabIndex={-1} ref={listHeading}>{tx("Study cards")}</h2>
        <div className="field-row study-buttons" role="group" aria-label={tx("Study card filters")}>
          {filters.map(([id, title]) => (
            <button key={id} type="button" className={filter === id ? "primary" : "secondary"}
              aria-pressed={filter === id} onClick={() => setFilter(id)}>{tx(title)}</button>
          ))}
        </div>
        {!workspace.cards.length && <>
          <p>{tx("Start with a source excerpt in the exercise tutor.")}</p>
          <button type="button" className="text-button" onClick={openPractice}>{tx("Practice an exercise")}</button>
        </>}
        {cards.length ? (
          <ul className="study-card-list">
            {cards.map((card) => (
              <li key={card.id}>
                <h3 className="library-transcript">{card.content.prompt}</h3>
                <p className="muted small">{card.content.topic} · {tx(card.content.kind === "quiz" ? "Quiz question" : "Flashcard")}</p>
                <p>{tx("Next review · {0}", formatStudyDay(card.due_day, locale))}</p>
                <p className="small">{card.source.name}{card.source.page === null ? tx(" · Pasted text") : tx(" · Page {0}", card.source.page)}</p>
                <div className="field-row study-buttons">
                  {!card.archived && card.due_day <= workspace.today && (
                    <button type="button" className="primary" disabled={pending || panel !== null} onClick={() => { setFailure(null); setPanel({ kind: "review", card }); }}>{tx("Review card")}</button>
                  )}
                  <button type="button" className="text-button" disabled={pending || panel !== null} onClick={() => { setFailure(null); setPanel({ kind: "edit", card }); }}>{tx("Edit study card")}</button>
                  <button type="button" className="text-button" disabled={pending || panel !== null} onClick={() => { setFailure(null); setPanel({ kind: "history", card }); }}>{tx("Review history")}</button>
                  <button type="button" className="text-button" disabled={pending || panel !== null} onClick={() => openCitation({ documentId: card.source.document_id,
                    revisionId: card.source.revision_id, page: card.source.page, savedIndex: card.source.saved_index,
                  })}>{tx(card.source.page === null ? "Read cited excerpt" : "Read cited page")}</button>
                  <button type="button" className="text-button" disabled={pending || panel !== null} onClick={() => void save(`/cards/${card.id}/archive`, "POST", {
                    expected_version: card.version, archived: !card.archived,
                  }, card.id)}>{tx(card.archived ? "Restore study card" : "Archive study card")}</button>
                </div>
              </li>
            ))}
          </ul>
        ) : !!workspace.cards.length && <p>{tx("No cards in this view.")}</p>}
      </section>
      <StudyStudio courseId={courseId} activeCards={workspace.cards.filter((card) => !card.archived)}
        onCardSaved={updateCard} openCitation={openCitation} />
      <StudyMastery courseId={courseId} revision={changes} />
    </>
  );
}
