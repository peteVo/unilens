import { berlinDay } from "./index";

export type StudyBox = 0 | 1 | 2 | 3 | 4 | 5;
export type StudyOutcome = "remembered" | "again";

const reviewIntervals = [1, 1, 3, 7, 14, 30] as const;
const rememberedBoxes = [1, 2, 3, 4, 5, 5] as const;

export function studyReviewSchedule(box: StudyBox, outcome: StudyOutcome, at: Date) {
  const nextBox: StudyBox = outcome === "again" ? 0 : rememberedBoxes[box];
  const intervalDays = reviewIntervals[nextBox];
  const reviewDay = berlinDay(at);
  const due = new Date(reviewDay + "T00:00:00Z");
  due.setUTCDate(due.getUTCDate() + intervalDays);
  return { box: nextBox, review_day: reviewDay, due_day: due.toISOString().slice(0, 10), interval_days: intervalDays };
}
