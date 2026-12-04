import { describe, expect, it } from "vitest";
import { studyReviewSchedule, type StudyBox } from "../packages/core/study-schedule";

describe("study review scheduling", () => {
  it("advances remembered items through fixed intervals and resets missed items", () => {
    const time = new Date("2026-06-01T10:00:00.000Z");
    const boxes: StudyBox[] = [0, 1, 2, 3, 4, 5];
    expect(boxes.map((box) => studyReviewSchedule(box, "remembered", time))).toEqual([
      { box: 1, review_day: "2026-06-01", due_day: "2026-06-02", interval_days: 1 },
      { box: 2, review_day: "2026-06-01", due_day: "2026-06-04", interval_days: 3 },
      { box: 3, review_day: "2026-06-01", due_day: "2026-06-08", interval_days: 7 },
      { box: 4, review_day: "2026-06-01", due_day: "2026-06-15", interval_days: 14 },
      { box: 5, review_day: "2026-06-01", due_day: "2026-07-01", interval_days: 30 },
      { box: 5, review_day: "2026-06-01", due_day: "2026-07-01", interval_days: 30 },
    ]);
    expect(boxes.map((box) => studyReviewSchedule(box, "again", time))).toEqual(
      boxes.map(() => ({ box: 0, review_day: "2026-06-01", due_day: "2026-06-02", interval_days: 1 })),
    );
  });

  it.each([
    ["2026-03-28T22:59:59Z", "2026-03-28", "2026-03-29"],
    ["2026-03-28T23:00:00Z", "2026-03-29", "2026-03-30"],
    ["2026-03-29T22:00:00Z", "2026-03-30", "2026-03-31"],
    ["2026-10-24T21:59:59Z", "2026-10-24", "2026-10-25"],
    ["2026-10-24T22:00:00Z", "2026-10-25", "2026-10-26"],
    ["2026-10-25T23:00:00Z", "2026-10-26", "2026-10-27"],
    ["2026-12-31T23:00:00Z", "2027-01-01", "2027-01-02"],
    ["2028-02-28T12:00:00Z", "2028-02-28", "2028-02-29"],
  ])("moves to the next Berlin calendar day for %s", (at, review_day, due_day) => {
    expect(studyReviewSchedule(0, "remembered", new Date(at))).toMatchObject({ review_day, due_day });
  });
});
