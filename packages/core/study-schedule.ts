import { berlinDay } from "./index";

export type StudyBox = 0 | 1 | 2 | 3 | 4 | 5;
export type StudyOutcome = "remembered" | "again";
export type StudyGrade = "again" | "hard" | "good" | "easy";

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

/** Adaptive 4-grade scheduler staying strictly within the SQLite box (0-5) and interval (1/3/7/14/30) bounds. */
export function studyReviewScheduleAdaptive(
  box: StudyBox,
  grade: StudyGrade,
  at: Date,
  recentLapses = 0,
) {
  let nextBox: StudyBox;
  if (grade === "again") {
    // Soft lapse for mature cards without repeated lapses avoids wiping long-term mastery on one slip.
    nextBox = box >= 4 && recentLapses === 0 ? 1 : 0;
  } else if (grade === "hard") {
    nextBox = box === 0 ? 1 : box;
  } else if (grade === "easy") {
    nextBox = Math.min(5, box + 2) as StudyBox;
  } else {
    nextBox = rememberedBoxes[box];
  }
  const intervalDays = grade === "again" ? 1 : reviewIntervals[nextBox];
  const reviewDay = berlinDay(at);
  return {
    box: nextBox,
    review_day: reviewDay,
    due_day: shiftStudyDay(reviewDay, intervalDays),
    interval_days: intervalDays,
  };
}

export function isLeechCard(
  reviews: readonly { outcome: StudyOutcome }[],
  threshold = 4,
) {
  let lapses = 0;
  for (const review of reviews) {
    if (review.outcome === "again") lapses++;
    if (lapses >= threshold) return true;
  }
  return false;
}
