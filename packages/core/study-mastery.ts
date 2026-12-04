import { z } from "zod";
import { normalizeSearch } from "./search";
import { shiftStudyDay, type StudyOutcome } from "./study-schedule";
import { studyCardLimit } from "./study";

export const masteryWindowDays = 30;
export const masteryMinimumCards = 3;

export const topicMastery = z.object({
  topic: z.string().min(1).max(80),
  active_cards: z.number().int().positive(),
  reviewed_cards: z.number().int().nonnegative(),
  remembered_cards: z.number().int().nonnegative(),
  percent: z.number().int().min(0).max(100).nullable(),
});

export type TopicMastery = z.infer<typeof topicMastery>;

export const studyMastery = z.object({
  window_days: z.literal(masteryWindowDays),
  minimum_cards: z.literal(masteryMinimumCards),
  topics: z.array(topicMastery).max(studyCardLimit),
});

export type StudyMastery = z.infer<typeof studyMastery>;

type StudyMasteryItem = {
  topic: string;
  archived: boolean;
  latest_review: { review_day: string; outcome: StudyOutcome } | null;
};

export function estimateTopicMastery(items: StudyMasteryItem[], today: string): TopicMastery[] {
  const firstDay = shiftStudyDay(today, 1 - masteryWindowDays);
  const topics = new Map<string, TopicMastery>();
  for (const { topic, archived, latest_review: review } of items) {
    if (archived) continue;
    const key = normalizeSearch(topic).trim().replace(/\s+/gu, " ") || topic;
    let counts = topics.get(key);
    if (!counts) {
      counts = { topic, active_cards: 0, reviewed_cards: 0, remembered_cards: 0, percent: null };
      topics.set(key, counts);
    }
    counts.active_cards++;
    if (review && review.review_day >= firstDay && review.review_day <= today) {
      counts.reviewed_cards++;
      if (review.outcome === "remembered") counts.remembered_cards++;
    }
  }
  return [...topics.values()].map((counts) => ({
    ...counts,
    percent: counts.reviewed_cards >= masteryMinimumCards
      ? Math.round(100 * counts.remembered_cards / counts.reviewed_cards)
      : null,
  }));
}
