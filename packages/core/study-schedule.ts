import { berlinDay } from "./index";

export type StudyBox = 0 | 1 | 2 | 3 | 4 | 5;
export type StudyOutcome = "remembered" | "again";

const reviewIntervals = [1, 1, 3, 7, 14, 30] as const;
const rememberedBoxes = [1, 2, 3, 4, 5, 5] as const;

export function shiftStudyDay(day: string, days: number) {
  const date = new Date(day + "T00:00:00Z");
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function studyReviewSchedule(box: StudyBox, outcome: StudyOutcome, at: Date) {
  const nextBox: StudyBox = outcome === "again" ? 0 : rememberedBoxes[box];
  const intervalDays = reviewIntervals[nextBox];
  const reviewDay = berlinDay(at);
  return { box: nextBox, review_day: reviewDay, due_day: shiftStudyDay(reviewDay, intervalDays), interval_days: intervalDays };
}
