import { expect, it } from "vitest";
import { estimateTopicMastery } from "../packages/core/study-mastery";
import type { StudyOutcome } from "../packages/core/study-schedule";

function card(topic: string, review_day?: string, outcome?: StudyOutcome, archived = false) {
  return { topic, archived, latest_review: review_day && outcome ? { review_day, outcome } : null };
}

it("reports recent recall on distinct active cards with reviewed and total counts", () => {
  const result = estimateTopicMastery([
    card("Đồ thị", "2026-03-30", "remembered"),
    card("do thi", "2026-03-01", "remembered"),
    card("Đồ thị", "2026-03-29", "again"),
    card("Đồ thị", "2026-02-28", "remembered"),
    card("Đồ thị", "2026-03-31", "remembered"),
    card("Đồ thị", "2026-03-30", "remembered", true),
    card("Đồ thị"),
  ], "2026-03-30");
  expect(result).toEqual([
    { topic: "Đồ thị", active_cards: 6, reviewed_cards: 3, remembered_cards: 2, percent: 67 },
  ]);
});

it("keeps thin and missing evidence explicit instead of scoring it", () => {
  const result = estimateTopicMastery([
    card("Induktion", "2026-01-02", "again"),
    card("induktion"),
    card("Analysis", "2025-11-30", "remembered"),
    card("Archived only", "2026-01-02", "remembered", true),
  ], "2026-01-02");
  expect(result).toEqual([
    { topic: "Induktion", active_cards: 2, reviewed_cards: 1, remembered_cards: 0, percent: null },
    { topic: "Analysis", active_cards: 1, reviewed_cards: 0, remembered_cards: 0, percent: null },
  ]);
});
