import { useEffect, useRef, useState, type FormEvent } from "react";
import type { Course } from "../../../packages/core/index";
import type { LibraryDocument } from "../../../packages/core/library";
import {
  mockExamBuildResult,
  mockExamResult,
  planMockExamRevision,
  type MockExamBuildResult,
  type MockExamResult,
} from "../../../packages/core/mock-exams";
import {
  pastExam,
  pastExamIndex,
  type PastExam,
} from "../../../packages/core/past-exams";
import { shiftStudyDay } from "../../../packages/core/study-schedule";
import { studyWorkspace, type StudyCard } from "../../../packages/core/study";
import { ExamPrep } from "./ExamPrep";
import type { LibraryCitation } from "./Library";
import { libraryJson } from "./libraryClient";
import { fetchStudy, formatStudyDay, StudyRequestError } from "./StudyClient";
import { useLocale, useText } from "./text";

type Props = {
  courses: Course[];
  openCitation: (courseId: string, citation: LibraryCitation) => void;
};

type PdfRevision = {
  document: LibraryDocument;
  revision: LibraryDocument["revisions"][number];
};

function pdfRevisions(documents: LibraryDocument[] | null): PdfRevision[] {
  return (documents ?? []).flatMap((document) =>
    document.kind === "pdf"
      ? document.revisions.map((revision) => ({ document, revision }))
      : [],
  );
}

function studyDayOrEmpty(day: string | null) {
  return day ?? "";
}

export function Exams({ courses, openCitation }: Props) {
  const tx = useText();
  const [courseId, setCourseId] = useState(courses[0]?.id ?? "");
  return (
    <div className="exams-layout">
      <label className="study-module">
        {tx("Exam module")}
        <select value={courseId} onChange={(event) => setCourseId(event.currentTarget.value)}>
          <option value="">{tx("Choose a module")}</option>
          {courses.map((course) => <option key={course.id} value={course.id}>{course.name}</option>)}
        </select>
      </label>
      {courses.some(({ id }) => id === courseId) ? (
        <CourseExams key={courseId} courseId={courseId}
          openCitation={(citation) => openCitation(courseId, citation)} />
      ) : <p>{tx("Choose a module to prepare for its exams.")}</p>}
    </div>
  );
}

function CourseExams({ courseId, openCitation }: {
  courseId: string;
  openCitation: (citation: LibraryCitation) => void;
}) {
  const tx = useText();
  const locale = useLocale();
  const [exams, setExams] = useState<PastExam[] | null>(null);
  const [documents, setDocuments] = useState<LibraryDocument[] | null>(null);
  const [study, setStudy] = useState<{ today: string; cards: StudyCard[] } | null>(null);
  const [examsFailed, setExamsFailed] = useState(false);
  const [catalogFailed, setCatalogFailed] = useState(false);
  const [studyFailed, setStudyFailed] = useState(false);
  const [reload, setReload] = useState(0);
  const [editing, setEditing] = useState<PastExam | null>(null);
  const [notice, setNotice] = useState("");
  const [failure, setFailure] = useState("");
  const examHeading = useRef<HTMLHeadingElement>(null);
  const mockHeading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const request = new AbortController();
    setExamsFailed(false);
    void fetchStudy(`/exams?course_id=${encodeURIComponent(courseId)}`, pastExamIndex, {
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(15_000)]),
    }).then(({ exams: saved }) => {
      if (!request.signal.aborted) setExams(saved);
    }).catch(() => {
      if (!request.signal.aborted) setExamsFailed(true);
    });
    return () => request.abort();
  }, [courseId, reload]);

  useEffect(() => {
    const request = new AbortController();
    setCatalogFailed(false);
    void libraryJson<{ documents: LibraryDocument[] }>("?course_id=" + encodeURIComponent(courseId), {
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(15_000)]),
    }).then(({ documents: saved }) => {
      if (!request.signal.aborted) setDocuments(saved);
    }).catch(() => {
      if (!request.signal.aborted) setCatalogFailed(true);
    });
    return () => request.abort();
  }, [courseId, reload]);

  useEffect(() => {
    const request = new AbortController();
    setStudyFailed(false);
    void fetchStudy(`?course_id=${encodeURIComponent(courseId)}`, studyWorkspace, {
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(20_000)]),
    }).then((value) => {
      if (!request.signal.aborted) setStudy({ today: value.today, cards: value.cards });
    }).catch(() => {
      if (!request.signal.aborted) setStudyFailed(true);
    });
    return () => request.abort();
  }, [courseId, reload]);

  const revisions = pdfRevisions(documents);
  const quizCards = (study?.cards ?? []).filter((card) => !card.archived && card.content.kind === "quiz");
  const [revisionId, setRevisionId] = useState("");
  const [page, setPage] = useState("1");
  const [selected, setSelected] = useState<Record<string, number>>({});
  const [mock, setMock] = useState<MockExamBuildResult | null>(null);
  const [answers, setAnswers] = useState<(number | null)[]>([]);
  const [result, setResult] = useState<MockExamResult | null>(null);
  const [mockFailure, setMockFailure] = useState("");
  const [mockPending, setMockPending] = useState(false);
  const [planTarget, setPlanTarget] = useState("");
  const [plan, setPlan] = useState<ReturnType<typeof planMockExamRevision> | null>(null);
  const [planFailure, setPlanFailure] = useState("");
  const [examPending, setExamPending] = useState(false);
  const [examFailure, setExamFailure] = useState("");

  useEffect(() => {
    if (quizCards.length) {
      setSelected(Object.fromEntries(quizCards.map((card) => [card.id, 1])));
      setPlanTarget(study ? shiftStudyDay(study.today, 14) : "");
    } else {
      setSelected({});
    }
  }, [study, courseId]);

  const selectedRevision = revisions.find(({ revision }) => revision.id === revisionId) ?? revisions[0];
  const selectedCount = Object.keys(selected).length;

  function openExamSource(exam: PastExam) {
    openCitation({
      documentId: exam.document_id,
      revisionId: exam.revision_id,
      page: exam.page,
    });
  }

  function openMockSource(question: MockExamBuildResult["questions"][number]) {
    openCitation({
      documentId: question.source.document_id,
      revisionId: question.source.revision_id,
      page: question.source.page,
      savedIndex: question.source.saved_index,
    });
  }

  function resetMock() {
    setMock(null);
    setAnswers([]);
    setResult(null);
    setPlan(null);
    setPlanFailure("");
    setMockFailure("");
  }

  async function createExam(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedRevision || examPending) return;
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const title = String(form.get("title") ?? "").trim();
    const sitting = String(form.get("sitting_day") ?? "").trim();
    const provenance = String(form.get("provenance_note") ?? "").trim();
    setExamPending(true);
    setExamFailure("");
    setNotice("");
    try {
      const saved = await fetchStudy("/exams", pastExam, {
        method: "POST",
        signal: AbortSignal.timeout(15_000),
        body: {
          course_id: courseId,
          revision_id: selectedRevision.revision.id,
          page: Number(page),
          title,
          sitting_day: sitting || null,
          provenance_note: provenance,
        },
      });
      setExams((current) => current ? [saved, ...current.filter(({ id }) => id !== saved.id)] : [saved]);
      setNotice(tx("Past exam added to the index."));
      setPage("1");
      setRevisionId("");
      formElement.reset();
      requestAnimationFrame(() => examHeading.current?.focus());
    } catch (error) {
      setExamFailure(examFailureText(error));
    } finally {
      setExamPending(false);
    }
  }

  function examFailureText(error: unknown) {
    if (error instanceof StudyRequestError && error.status === 409)
      return tx("This revision is already indexed or the past exam index is full.");
    if (error instanceof StudyRequestError && error.status === 404)
      return tx("The selected original is unavailable. Reload the module library.");
    if (error instanceof StudyRequestError && error.status === 400)
      return tx("Choose a page inside the original PDF and check the sitting date.");
    return tx("The past exam could not be indexed. Try again.");
  }

  async function updateExam(exam: PastExam, archived = exam.archived) {
    const saved = await fetchStudy(`/exams/${exam.id}`, pastExam, {
      method: "PATCH",
      signal: AbortSignal.timeout(15_000),
      body: {
        expected_version: exam.version,
        title: exam.title,
        sitting_day: exam.sitting_day,
        provenance_note: exam.provenance_note,
        archived,
      },
    });
    setExams((current) => current && current.map((item) => item.id === saved.id ? saved : item));
    setEditing(null);
    setNotice(tx(archived ? "Past exam archived." : "Past exam restored."));
    return saved;
  }

  async function archiveExam(exam: PastExam) {
    setExamFailure("");
    try {
      await updateExam(exam, !exam.archived);
    } catch (error) {
      setExamFailure(examFailureText(error));
    }
  }

  async function editExam(event: FormEvent<HTMLFormElement>, exam: PastExam) {
    event.preventDefault();
    if (examPending) return;
    const form = new FormData(event.currentTarget);
    const title = String(form.get("title") ?? "").trim();
    const sitting = String(form.get("sitting_day") ?? "").trim();
    const provenance = String(form.get("provenance_note") ?? "").trim();
    setExamPending(true);
    setExamFailure("");
    try {
      const saved = await fetchStudy(`/exams/${exam.id}`, pastExam, {
        method: "PATCH",
        signal: AbortSignal.timeout(15_000),
        body: {
          expected_version: exam.version,
          title,
          sitting_day: sitting || null,
          provenance_note: provenance,
          archived: exam.archived,
        },
      });
      setExams((current) => current && current.map((item) => item.id === saved.id ? saved : item));
      setEditing(null);
      setNotice(tx("Past exam details saved."));
    } catch (error) {
      setExamFailure(examFailureText(error));
    } finally {
      setExamPending(false);
    }
  }

  function toggleCard(id: string, checked: boolean) {
    setSelected((current) => {
      if (!checked) {
        const next = { ...current };
        delete next[id];
        return next;
      }
      if (Object.keys(current).length >= 30) return current;
      return { ...current, [id]: current[id] ?? 1 };
    });
  }

  function setPoints(id: string, value: number) {
    setSelected((current) => ({ ...current, [id]: Math.max(1, Math.min(20, value || 1)) }));
  }

  async function buildMock() {
    if (!selectedCount || mockPending) return;
    setMockPending(true);
    setMockFailure("");
    resetMock();
    try {
      const built = await fetchStudy("/mock", mockExamBuildResult, {
        method: "POST",
        signal: AbortSignal.timeout(20_000),
        body: {
          course_id: courseId,
          questions: Object.entries(selected).map(([card_id, points]) => ({ card_id, points })),
        },
      });
      setMock(built);
      setAnswers(built.questions.map(() => null));
      setPlanTarget(study ? shiftStudyDay(study.today, 14) : "");
      requestAnimationFrame(() => mockHeading.current?.focus());
    } catch (error) {
      setMockFailure(error instanceof StudyRequestError && error.status === 409
        ? tx("Some quiz cards changed. Reload Study and build the mock exam again.")
        : tx("The mock exam could not be built. Try again."));
    } finally {
      setMockPending(false);
    }
  }

  async function submitMock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!mock || mockPending) return;
    setMockPending(true);
    setMockFailure("");
    try {
      const graded = await fetchStudy("/mock/grade", mockExamResult, {
        method: "POST",
        signal: AbortSignal.timeout(20_000),
        body: { course_id: courseId, questions: mock.questions, answers },
      });
      setResult(graded);
      setPlan(null);
      setPlanFailure("");
    } catch (error) {
      setMockFailure(error instanceof StudyRequestError && error.status === 409
        ? tx("This mock exam changed. Build a new mock exam and try again.")
        : tx("The mock exam could not be graded. Try again."));
    } finally {
      setMockPending(false);
    }
  }

  function makePlan(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!result || !study) return;
    setPlanFailure("");
    try {
      setPlan(planMockExamRevision(result.topics, study.today, planTarget));
    } catch {
      setPlanFailure(tx("Choose an exam date after today."));
    }
  }

  if (examsFailed && !exams) return (
    <div>
      <p role="alert" className="warning-text">{tx("Past exams could not be loaded.")}</p>
      <button type="button" className="secondary" onClick={() => setReload((value) => value + 1)}>{tx("Retry")}</button>
    </div>
  );

  return (
    <div className="exams-sections">
      {notice && <p role="status" className="exams-notice">{notice}</p>}
      {examFailure && <p role="alert" className="warning-text">{examFailure}</p>}
      <section className="study-panel" aria-labelledby="past-exams-heading">
        <h2 id="past-exams-heading" tabIndex={-1} ref={examHeading}>{tx("Past exams")}</h2>
        <p>{tx("Index an authorized past exam from an uploaded original PDF. Every entry keeps its exact revision, page and fingerprint.")}</p>
        {catalogFailed ? (
          <p role="alert" className="warning-text">{tx("Module originals could not be loaded.")}</p>
        ) : documents === null ? (
          <p role="status">{tx("Loading module originals…")}</p>
        ) : revisions.length ? (
          <details className="library-upload" open={!exams?.length}>
            <summary>{tx("Add a past exam")}</summary>
            <form onSubmit={(event) => void createExam(event)}>
              <label>{tx("Original PDF revision")}
                <select value={selectedRevision?.revision.id ?? ""} onChange={(event) => {
                  setRevisionId(event.currentTarget.value);
                  setPage("1");
                }} disabled={examPending}>
                  {revisions.map(({ document, revision }, index) => (
                    <option key={revision.id} value={revision.id}>
                      {tx("Revision {0} · {1} · {2}", revisions.length - index,
                        new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(new Date(revision.created_at)),
                        document.name)}
                    </option>
                  ))}
                </select>
              </label>
              <label>{tx("Starting page")}
                <input type="number" min={1} max={selectedRevision?.revision.page_count ?? 200}
                  value={page} required disabled={examPending}
                  onChange={(event) => setPage(event.currentTarget.value)} />
              </label>
              <label>{tx("Exam title")}
                <input name="title" maxLength={160} required disabled={examPending} />
              </label>
              <label>{tx("Sitting date (optional)")}
                <input name="sitting_day" type="date" disabled={examPending} />
              </label>
              <label>{tx("Provenance note")}
                <textarea name="provenance_note" maxLength={500} rows={2} disabled={examPending} />
              </label>
              <button type="submit" className="primary" disabled={examPending}>
                {tx(examPending ? "Indexing past exam…" : "Index past exam")}
              </button>
            </form>
          </details>
        ) : (
          <p className="muted">{tx("Import a PDF in the Library before indexing a past exam.")}</p>
        )}

        {exams === null ? <p role="status">{tx("Loading past exams…")}</p> : exams.length === 0 ? (
          <p>{tx("No past exams indexed for this module.")}</p>
        ) : (
          <ul className="exam-list">
            {exams.map((exam) => (
              <li key={exam.id} className={exam.archived ? "archived" : ""}>
                <div className="exam-list-heading">
                  <h3>{exam.title}</h3>
                  <span className={exam.available ? "verification" : "verification review"}>
                    {tx(exam.available ? "Original available" : "Original unavailable")}
                  </span>
                </div>
                <p className="small muted">
                  {exam.sitting_day ? formatStudyDay(exam.sitting_day, locale) : tx("Sitting date not set")}
                  {" · "}
                  {tx("Page {0}", exam.page)}
                  {" · "}
                  {exam.source_name}
                </p>
                {exam.provenance_note && <p className="small">{exam.provenance_note}</p>}
                {exam.archived && <p className="small">{tx("Archived")}</p>}
                <div className="field-row">
                  <button type="button" className="secondary" disabled={!exam.available}
                    onClick={() => openExamSource(exam)}>{tx("Open original page")}</button>
                  <button type="button" className="text-button" onClick={() => {
                    setEditing(exam);
                    setExamFailure("");
                  }}>{tx("Edit past exam")}</button>
                  <button type="button" className="text-button" onClick={() => void archiveExam(exam)}>
                    {tx(exam.archived ? "Restore past exam" : "Archive past exam")}
                  </button>
                </div>
                {editing?.id === exam.id && (
                  <form className="study-form exam-edit" onSubmit={(event) => void editExam(event, exam)}>
                    <label>{tx("Exam title")}
                      <input name="title" defaultValue={exam.title} maxLength={160} required disabled={examPending} />
                    </label>
                    <label>{tx("Sitting date (optional)")}
                      <input name="sitting_day" type="date" defaultValue={studyDayOrEmpty(exam.sitting_day)} disabled={examPending} />
                    </label>
                    <label>{tx("Provenance note")}
                      <textarea name="provenance_note" defaultValue={exam.provenance_note} maxLength={500} rows={2} disabled={examPending} />
                    </label>
                    <div className="field-row">
                      <button type="submit" className="primary" disabled={examPending}>{tx("Save past exam")}</button>
                      <button type="button" className="text-button" disabled={examPending}
                        onClick={() => setEditing(null)}>{tx("Cancel")}</button>
                    </div>
                  </form>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="study-panel" aria-labelledby="mock-exam-heading">
        <h2 id="mock-exam-heading" tabIndex={-1} ref={mockHeading}>{tx("Mock exam")}</h2>
        {studyFailed ? <>
          <p role="alert" className="warning-text">{tx("Study quiz cards could not be loaded.")}</p>
          <button type="button" className="secondary" onClick={() => setReload((value) => value + 1)}>{tx("Retry")}</button>
        </> : study === null ? <p role="status">{tx("Loading quiz cards…")}</p> : quizCards.length === 0 ? (
          <p>{tx("Create at least one quiz card in Study before building a mock exam.")}</p>
        ) : result && mock ? (
          <MockResult result={result} mock={mock} locale={locale} today={study.today}
            plan={plan} planTarget={planTarget} planFailure={planFailure}
            setPlanTarget={setPlanTarget} makePlan={makePlan}
            openSource={openMockSource} onReset={resetMock} />
        ) : mock ? (
          <form onSubmit={(event) => void submitMock(event)}>
            <p>{tx("Answer every question you can. Unanswered questions remain explicit in the rubric.")}</p>
            <ol className="mock-question-list">
              {mock.questions.map((question, index) => (
                <li key={question.card_id}>
                  <fieldset className="mock-question">
                    <legend>{tx("Question {0} · {1} points", index + 1, question.points)}</legend>
                    <p>{question.prompt}</p>
                    <p className="small muted">{question.topic}</p>
                    {question.choices.map((choice, choiceIndex) => (
                      <label key={choice}>
                        <input type="radio" name={`mock-${question.card_id}`}
                          checked={answers[index] === choiceIndex}
                          onChange={() => setAnswers((current) => current.map((value, slot) => slot === index ? choiceIndex : value))} />
                        <span>{choice}</span>
                      </label>
                    ))}
                    <div className="field-row">
                      <button type="button" className="text-button" onClick={() => openMockSource(question)}>{tx("Open cited source")}</button>
                      <button type="button" className="text-button" onClick={() => setAnswers((current) =>
                        current.map((value, slot) => slot === index ? null : value))}>{tx("Clear answer")}</button>
                    </div>
                  </fieldset>
                </li>
              ))}
            </ol>
            {mockFailure && <p role="alert" className="warning-text">{mockFailure}</p>}
            <div className="field-row">
              <button type="submit" className="primary" disabled={mockPending}>
                {tx(mockPending ? "Grading mock exam…" : "Submit mock exam")}
              </button>
              <button type="button" className="text-button" disabled={mockPending} onClick={resetMock}>{tx("Cancel mock exam")}</button>
            </div>
          </form>
        ) : (
          <div>
            <p>{tx("Choose the quiz cards to include. Each question can carry a point weight from 1 to 20.")}</p>
            <div className="mock-card-actions">
              <button type="button" className="text-button" onClick={() => setSelected(Object.fromEntries(quizCards.slice(0, 30).map((card) => [card.id, 1])))}>{tx("Select first 30")}</button>
              <button type="button" className="text-button" onClick={() => setSelected({})}>{tx("Clear selection")}</button>
              <span className="small muted">{tx("{0} of 30 cards selected", selectedCount)}</span>
            </div>
            <ul className="mock-card-list">
              {quizCards.map((card) => (
                <li key={card.id}>
                  <label>
                    <input type="checkbox" checked={card.id in selected}
                      disabled={!(card.id in selected) && selectedCount >= 30}
                      onChange={(event) => toggleCard(card.id, event.currentTarget.checked)} />
                    <span>
                      <strong>{card.content.topic}</strong>
                      <span className="small">{card.content.prompt}</span>
                    </span>
                  </label>
                  {card.id in selected && (
                    <label className="mock-points">{tx("Points")}
                      <input type="number" min={1} max={20} value={selected[card.id]}
                        onChange={(event) => setPoints(card.id, Number(event.currentTarget.value))} />
                    </label>
                  )}
                </li>
              ))}
            </ul>
            {mockFailure && <p role="alert" className="warning-text">{mockFailure}</p>}
            <button type="button" className="primary" disabled={!selectedCount || mockPending} onClick={() => void buildMock()}>
              {tx(mockPending ? "Building mock exam…" : "Build mock exam")}
            </button>
          </div>
        )}
      </section>

      <ExamPrep
        courseId={courseId}
        exams={exams ?? []}
        today={study?.today ?? new Date().toISOString().slice(0, 10)}
        mockTopics={result?.topics ?? []}
        openCitation={openCitation}
        onCardSaved={() => setReload((value) => value + 1)}
      />
    </div>
  );
}

function MockResult({
  result, mock, locale, today, plan, planTarget, planFailure, setPlanTarget, makePlan, openSource, onReset,
}: {
  result: MockExamResult;
  mock: MockExamBuildResult;
  locale: string;
  today: string;
  plan: ReturnType<typeof planMockExamRevision> | null;
  planTarget: string;
  planFailure: string;
  setPlanTarget: (value: string) => void;
  makePlan: (event: FormEvent<HTMLFormElement>) => void;
  openSource: (question: MockExamBuildResult["questions"][number]) => void;
  onReset: () => void;
}) {
  const tx = useText();
  return (
    <div className="mock-result">
      <div className="exam-score" role="status">
        <strong>{tx("Score · {0} of {1}", result.earned, result.possible)}</strong>
        <span>{tx("{0} unanswered", result.unanswered)}</span>
      </div>
      <h3>{tx("Rubric by topic")}</h3>
      <ul className="mock-topic-list">
        {result.topics.map((topic) => (
          <li key={topic.topic}>
            <span>{topic.topic}</span>
            <span>{tx("{0} of {1} points", topic.earned, topic.possible)}</span>
          </li>
        ))}
      </ul>
      <h3>{tx("Question results")}</h3>
      <ol className="mock-result-list">
        {mock.questions.map((question, index) => {
          const item = result.items[index];
          const correct = item.choice === item.correct_choice;
          return (
            <li key={question.card_id}>
              <p><strong>{question.prompt}</strong></p>
              <p className={correct ? "small" : "small warning-text"}>
                {item.choice === null
                  ? tx("Unanswered")
                  : tx(correct ? "Correct" : "Incorrect")}
                {" · "}
                {tx("{0} of {1} points", item.earned, item.possible)}
              </p>
              <p className="small">{tx("Correct choice · {0}", question.choices[item.correct_choice])}</p>
              <button type="button" className="text-button" onClick={() => openSource(question)}>{tx("Open cited source")}</button>
            </li>
          );
        })}
      </ol>
      <h3>{tx("Revision plan")}</h3>
      <p>{tx("Plan study sessions before the sitting date. The plan uses the topic gaps above and never predicts exam content.")}</p>
      <form className="study-form" onSubmit={makePlan}>
        <label>{tx("Exam date")}
          <input type="date" min={shiftStudyDay(today, 1)} value={planTarget} required
            onChange={(event) => setPlanTarget(event.currentTarget.value)} />
        </label>
        <button type="submit" className="secondary">{tx("Plan revision")}</button>
      </form>
      {planFailure && <p role="alert" className="warning-text">{planFailure}</p>}
      {plan && (plan.sessions.length ? (
        <>
          <ol className="mock-plan-list">
            {plan.sessions.map((session) => (
              <li key={session.day + session.topic}>
                <time dateTime={session.day}>{formatStudyDay(session.day, locale)}</time>
                <span>{session.topic}</span>
                <span className="small muted">{tx("{0} of {1} points", session.earned, session.possible)}</span>
              </li>
            ))}
          </ol>
          {plan.remaining_topics.length > 0 && <p>{tx("Not scheduled before the exam: {0}", plan.remaining_topics.join(", "))}</p>}
        </>) : <p>{tx("No topic gaps remain. Use the saved review schedule in Study.")}</p>)}
      <button type="button" className="text-button" onClick={onReset}>{tx("Start another mock exam")}</button>
    </div>
  );
}
