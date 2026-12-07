import { useState, type FormEvent } from "react";
import {
  examExtractResponse,
  mockDraftResponse,
  readinessResponse,
  writtenFeedbackResponse,
  type ExamExtractResponse,
  type MockDraftItem,
  type MockDraftResponse,
  type ReadinessResponse,
  type WrittenFeedbackResponse,
} from "../../../packages/core/exam-prep";
import type { TopicRubric } from "../../../packages/core/mock-exams";
import type { PastExam } from "../../../packages/core/past-exams";
import { studyCard } from "../../../packages/core/study";
import { shiftStudyDay } from "../../../packages/core/study-schedule";
import type { LibraryCitation } from "./Library";
import { fetchStudy, formatStudyDay, StudyRequestError } from "./StudyClient";
import { useLocale, useText } from "./text";

const uncertaintyLabels = {
  high: "High uncertainty",
  medium: "Medium uncertainty",
  low: "Low uncertainty",
} as const;

const rubricStatusLabels = {
  met: "Met",
  partial: "Partial",
  missing: "Missing",
  uncertain: "Uncertain",
} as const;

export function ExamPrep({
  courseId,
  exams,
  today,
  mockTopics,
  openCitation,
  onCardSaved,
}: {
  courseId: string;
  exams: PastExam[];
  today: string;
  mockTopics: TopicRubric[];
  openCitation: (citation: LibraryCitation) => void;
  onCardSaved: () => void;
}) {
  const tx = useText();
  const locale = useLocale();
  const language = locale.startsWith("de") ? "de" : locale.startsWith("vi") ? "vi" : "en";
  const activeExams = exams.filter((e) => !e.archived && e.available);

  const [selectedExamId, setSelectedExamId] = useState(activeExams[0]?.id ?? "");
  const [extracting, setExtracting] = useState(false);
  const [extracted, setExtracted] = useState<ExamExtractResponse | null>(null);
  const [extractError, setExtractError] = useState("");

  const [generating, setGenerating] = useState(false);
  const [draftResult, setDraftResult] = useState<MockDraftResponse | null>(null);
  const [draftError, setDraftError] = useState("");
  const [savingIndex, setSavingIndex] = useState<number | null>(null);
  const [savedIndices, setSavedIndices] = useState<Record<number, boolean>>({});
  const [writtenAnswers, setWrittenAnswers] = useState<Record<number, string>>({});
  const [writtenFeedback, setWrittenFeedback] = useState<Record<number, WrittenFeedbackResponse>>({});
  const [checkingIndex, setCheckingIndex] = useState<number | null>(null);

  const [targetDay, setTargetDay] = useState(shiftStudyDay(today, 14));
  const [readinessLoading, setReadinessLoading] = useState(false);
  const [readiness, setReadiness] = useState<ReadinessResponse | null>(null);
  const [readinessError, setReadinessError] = useState("");

  const effectiveExamId = activeExams.some((e) => e.id === selectedExamId)
    ? selectedExamId
    : (activeExams[0]?.id ?? "");

  async function runExtract(useAi: boolean) {
    if (!effectiveExamId || extracting) return;
    setExtracting(true);
    setExtractError("");
    try {
      const res = await fetchStudy(
        `/exams/${encodeURIComponent(effectiveExamId)}/extract`,
        examExtractResponse,
        {
          method: "POST",
          body: { language, use_ai: useAi },
          signal: AbortSignal.timeout(useAi ? 95_000 : 15_000),
        },
      );
      setExtracted(res);
    } catch (err) {
      setExtractError(err instanceof StudyRequestError ? err.message : tx("Could not extract exam candidates."));
    } finally {
      setExtracting(false);
    }
  }

  async function generateMockDrafts() {
    if (generating) return;
    setGenerating(true);
    setDraftError("");
    setSavedIndices({});
    setWrittenFeedback({});
    try {
      const res = await fetchStudy("/exams/generate-mock", mockDraftResponse, {
        method: "POST",
        body: {
          course_id: courseId,
          language,
          exam_ids: effectiveExamId ? [effectiveExamId] : [],
          topics: extracted?.topics.slice(0, 6) ?? [],
          max_items: 4,
          include_written: true,
        },
        signal: AbortSignal.timeout(95_000),
      });
      setDraftResult(res);
    } catch (err) {
      setDraftError(err instanceof StudyRequestError ? err.message : tx("Could not generate mock exam drafts."));
    } finally {
      setGenerating(false);
    }
  }

  async function saveMcqDraft(index: number, item: Extract<MockDraftItem, { kind: "mcq" }>) {
    if (savingIndex !== null) return;
    setSavingIndex(index);
    setDraftError("");
    try {
      await fetchStudy("/cards", studyCard, {
        method: "POST",
        body: {
          course_id: courseId,
          content: {
            kind: "quiz",
            topic: item.topic,
            prompt: item.prompt,
            choices: item.choices,
            correct_choice: item.correct_choice,
            explanation: "",
          },
          source: item.source,
        },
        signal: AbortSignal.timeout(15_000),
      });
      setSavedIndices((prev) => ({ ...prev, [index]: true }));
      onCardSaved();
    } catch (err) {
      setDraftError(err instanceof StudyRequestError ? err.message : tx("Could not save quiz card."));
    } finally {
      setSavingIndex(null);
    }
  }

  async function checkWrittenDraft(index: number, item: Extract<MockDraftItem, { kind: "written" }>) {
    const answer = (writtenAnswers[index] ?? "").trim();
    if (!answer || checkingIndex !== null) return;
    setCheckingIndex(index);
    setDraftError("");
    try {
      const res = await fetchStudy("/mock/written-feedback", writtenFeedbackResponse, {
        method: "POST",
        body: {
          course_id: courseId,
          language,
          topic: item.topic,
          prompt: item.prompt,
          rubric: item.rubric,
          student_answer: answer,
        },
        signal: AbortSignal.timeout(95_000),
      });
      setWrittenFeedback((prev) => ({ ...prev, [index]: res }));
    } catch (err) {
      setDraftError(err instanceof StudyRequestError ? err.message : tx("Could not evaluate written answer."));
    } finally {
      setCheckingIndex(null);
    }
  }

  async function assessReadiness(event: FormEvent) {
    event.preventDefault();
    if (readinessLoading) return;
    setReadinessLoading(true);
    setReadinessError("");
    try {
      const res = await fetchStudy("/exams/readiness", readinessResponse, {
        method: "POST",
        body: {
          course_id: courseId,
          start_day: today,
          target_day: targetDay,
          mock_topics: mockTopics,
          exam_topics: extracted?.topics ?? [],
        },
        signal: AbortSignal.timeout(15_000),
      });
      setReadiness(res);
    } catch (err) {
      setReadinessError(err instanceof StudyRequestError ? err.message : tx("Could not compute readiness plan."));
    } finally {
      setReadinessLoading(false);
    }
  }

  return (
    <section className="study-panel exam-prep-panel" aria-labelledby="exam-prep-heading">
      <h2 id="exam-prep-heading">{tx("Intelligent exam preparation")}</h2>
      <p className="small muted">
        {tx("Practice tools grounded in your saved past exams and module materials. UniLens never predicts exam questions or guarantees grades.")}
      </p>

      <div className="exam-prep-block">
        <h3>{tx("Extract candidate topics & questions")}</h3>
        {activeExams.length === 0 ? (
          <p className="muted">{tx("Add an available past exam PDF above to extract candidate topics and questions.")}</p>
        ) : (
          <>
            <label>
              {tx("Indexed past exam")}
              <select
                value={effectiveExamId}
                disabled={extracting}
                onChange={(e) => setSelectedExamId(e.currentTarget.value)}
              >
                {activeExams.map((exam) => (
                  <option key={exam.id} value={exam.id}>{exam.title}</option>
                ))}
              </select>
            </label>
            <div className="field-row">
              <button
                type="button"
                className="secondary"
                disabled={extracting}
                onClick={() => void runExtract(false)}
              >
                {extracting ? tx("Extracting…") : tx("Extract candidates locally")}
              </button>
              <button
                type="button"
                className="text-button"
                disabled={extracting}
                onClick={() => void runExtract(true)}
              >
                {tx("Refine with local AI")}
              </button>
            </div>
          </>
        )}
        {extractError && <p role="alert" className="warning-text">{extractError}</p>}
        {extracted && (
          <div className="exam-prep-results">
            <p role="status" className="small">
              {tx("Found {0} candidate questions across {1} topics.", extracted.candidates.length, extracted.topics.length)}
            </p>
            {extracted.candidates.length > 0 && (
              <ol className="exam-candidate-list">
                {extracted.candidates.map((cand, idx) => (
                  <li key={`${cand.label}-${idx}`}>
                    <p>
                      <strong>{cand.label}</strong> · {cand.topic}
                      {cand.points !== null ? " · " + tx("{0} points", cand.points) : ""}
                    </p>
                    <p className="small">{cand.prompt}</p>
                    <button
                      type="button"
                      className="text-button"
                      onClick={() =>
                        openCitation({
                          documentId: cand.source.document_id,
                          revisionId: cand.source.revision_id,
                          page: cand.source.page,
                          savedIndex: cand.source.saved_index,
                        })
                      }
                    >
                      {tx("Open cited source")}
                    </button>
                  </li>
                ))}
              </ol>
            )}
          </div>
        )}
      </div>

      <div className="exam-prep-block">
        <h3>{tx("Reviewable cited mock drafts & written rubric practice")}</h3>
        <p className="small muted">
          {tx("Drafts are never saved automatically. Review citations before saving quiz cards or practicing written answers.")}
        </p>
        <button
          type="button"
          className="secondary"
          disabled={generating}
          onClick={() => void generateMockDrafts()}
        >
          {generating ? tx("Generating cited drafts…") : tx("Generate cited mock drafts")}
        </button>
        {draftError && <p role="alert" className="warning-text">{draftError}</p>}
        {draftResult && (
          <div className="exam-prep-results">
            <p role="status" className="small">
              {tx("Verified {0} cited drafts ({1} unverified dropped).", draftResult.drafts.length, draftResult.dropped_unverified)}
            </p>
            <ol className="exam-draft-list">
              {draftResult.drafts.map((item, idx) => (
                <li key={`${item.kind}-${item.topic}-${idx}`} className="exam-draft-card">
                  <p>
                    <strong>{item.topic}</strong> · {tx(item.kind === "mcq" ? "Quiz draft" : "Written rubric draft")}
                    {" · "}{tx("{0} points", item.points)}
                  </p>
                  <p>{item.prompt}</p>
                  {item.kind === "mcq" ? (
                    <>
                      <ul>
                        {item.choices.map((choice, cIdx) => (
                          <li key={cIdx}>
                            {choice}{cIdx === item.correct_choice ? " ✓" : ""}
                          </li>
                        ))}
                      </ul>
                      <div className="field-row">
                        <button
                          type="button"
                          className="secondary"
                          disabled={savingIndex !== null || !!savedIndices[idx]}
                          onClick={() => void saveMcqDraft(idx, item)}
                        >
                          {savedIndices[idx] ? tx("Saved to Study") : tx("Save as quiz card")}
                        </button>
                        <button
                          type="button"
                          className="text-button"
                          onClick={() =>
                            openCitation({
                              documentId: item.source.document_id,
                              revisionId: item.source.revision_id,
                              page: item.source.page,
                              savedIndex: item.source.saved_index,
                            })
                          }
                        >
                          {tx("Open cited source")}
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                      <p className="small muted">{tx("Rubric criteria")}</p>
                      <ul>
                        {item.rubric.map((crit, cIdx) => <li key={cIdx}>{crit}</li>)}
                      </ul>
                      <label>
                        {tx("Your written answer")}
                        <textarea
                          rows={3}
                          maxLength={3000}
                          value={writtenAnswers[idx] ?? ""}
                          onChange={(e) => {
                            const value = e.currentTarget.value;
                            setWrittenAnswers((prev) => ({ ...prev, [idx]: value }));
                          }}
                        />
                      </label>
                      <div className="field-row">
                        <button
                          type="button"
                          className="secondary"
                          disabled={checkingIndex !== null || !(writtenAnswers[idx] ?? "").trim()}
                          onClick={() => void checkWrittenDraft(idx, item)}
                        >
                          {checkingIndex === idx ? tx("Checking rubric…") : tx("Check against rubric")}
                        </button>
                        <button
                          type="button"
                          className="text-button"
                          onClick={() =>
                            openCitation({
                              documentId: item.source.document_id,
                              revisionId: item.source.revision_id,
                              page: item.source.page,
                              savedIndex: item.source.saved_index,
                            })
                          }
                        >
                          {tx("Open cited source")}
                        </button>
                      </div>
                      {writtenFeedback[idx] && (
                        <div className="written-feedback-box" role="status">
                          {writtenFeedback[idx].supported ? (
                            <p>{writtenFeedback[idx].summary}</p>
                          ) : (
                            <p className="muted">
                              {tx("Saved module materials did not provide enough evidence to evaluate this answer.")}
                            </p>
                          )}
                          <ul>
                            {writtenFeedback[idx].criteria.map((cItem, cIdx) => (
                              <li key={cIdx}>
                                <strong>{tx(rubricStatusLabels[cItem.status])}</strong> · {cItem.criterion}: {cItem.note}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </>
                  )}
                </li>
              ))}
            </ol>
          </div>
        )}
      </div>

      <div className="exam-prep-block">
        <h3>{tx("Uncertainty-aware mastery & readiness schedule")}</h3>
        <form className="study-form" onSubmit={(e) => void assessReadiness(e)}>
          <label>
            {tx("Readiness target date")}
            <input
              type="date"
              min={shiftStudyDay(today, 1)}
              value={targetDay}
              required
              onChange={(e) => setTargetDay(e.currentTarget.value)}
            />
          </label>
          <button type="submit" className="secondary" disabled={readinessLoading}>
            {readinessLoading ? tx("Calculating…") : tx("Assess readiness")}
          </button>
        </form>
        {readinessError && <p role="alert" className="warning-text">{readinessError}</p>}
        {readiness && (
          <div className="exam-prep-results">
            {readiness.topics.length === 0 ? (
              <p className="muted">{tx("No study reviews, mock scores or extracted exam topics recorded yet.")}</p>
            ) : (
              <ul className="readiness-topic-list">
                {readiness.topics.map((item) => (
                  <li key={item.topic}>
                    <strong>{item.topic}</strong>
                    {" · "}
                    <span>{tx(uncertaintyLabels[item.uncertainty])}</span>
                    {item.confidence_low !== null && item.confidence_high !== null && (
                      <span>{" · "}{tx("Range {0}%–{1}%", item.confidence_low, item.confidence_high)}</span>
                    )}
                    <p className="small muted">{item.reason}</p>
                  </li>
                ))}
              </ul>
            )}
            {readiness.sessions.length > 0 && (
              <ol className="mock-plan-list">
                {readiness.sessions.map((session, idx) => (
                  <li key={`${session.day}-${session.topic}-${idx}`}>
                    <time dateTime={session.day}>{formatStudyDay(session.day, locale)}</time>
                    <span>{session.topic}</span>
                    <span className="small muted">{tx(uncertaintyLabels[session.uncertainty])}</span>
                  </li>
                ))}
              </ol>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
