import { useEffect, useState } from "react";
import { studyMastery, type StudyMastery as MasteryResult } from "../../../packages/core/study-mastery";
import { fetchStudy } from "./StudyClient";
import { useText } from "./text";

export function StudyMastery({ courseId, revision }: { courseId: string; revision: number }) {
  const tx = useText();
  const [result, setResult] = useState<{ courseId: string; revision: number; mastery: MasteryResult }>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const request = new AbortController();
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(10_000)]);
    setFailed(false);
    void fetchStudy("/mastery?course_id=" + encodeURIComponent(courseId), studyMastery, { signal })
      .then((mastery) => {
        if (!signal.aborted) setResult({ courseId, revision, mastery });
      })
      .catch(() => {
        if (!request.signal.aborted) setFailed(true);
      });
    return () => request.abort();
  }, [courseId, revision, attempt]);

  const data = result?.courseId === courseId && result.revision === revision ? result.mastery : undefined;
  return (
    <section aria-label={tx("Topic recall estimates")} className="study-mastery">
      <h3>{tx("Topic recall estimates")}</h3>
      {failed ? <>
        <p role="alert">{tx("Topic estimates could not be loaded.")}</p>
        <button type="button" className="secondary" onClick={() => setAttempt((value) => value + 1)}>{tx("Retry")}</button>
      </> : !data ? <p role="status">{tx("Loading topic estimates…")}</p> : (
        <>
          <p>{tx("Estimates use the latest review of each active card over the past {0} days. Each topic needs at least {1} reviewed cards for an estimate.", data.window_days, data.minimum_cards)}</p>
          {data.topics.length ? <ul>
            {data.topics.map((topic) => (
              <li key={topic.topic}>
                <h4>{topic.topic}</h4>
                <p>{tx("Reviewed {0} of {1} active cards. Remembered {2}.",
                  topic.reviewed_cards, topic.active_cards, topic.remembered_cards)}</p>
                {topic.percent === null
                  ? <p>{tx("More reviews needed for an estimate.")}</p>
                  : <p>{tx("Recent recall estimate · {0}%", topic.percent)}</p>}
              </li>
            ))}
          </ul> : <p>{tx("Add study cards to see their topics here.")}</p>}
        </>
      )}
    </section>
  );
}
