import { z } from "zod";
import { libraryPageEvidence } from "./library-evidence";
import { normalizeSearch } from "./search";
import { shiftStudyDay } from "./study-schedule";
import { studyQuizContent } from "./study";

export const mockQuestionLimit = 30;
export const mockQuestionSnapshot = studyQuizContent.safeExtend({
  card_id: z.string().uuid(),
  points: z.number().int().min(1).max(20),
  source: libraryPageEvidence,
});
export const mockAnswers = z.array(z.number().int().min(0).max(3).nullable()).min(1).max(mockQuestionLimit);
export type MockQuestionSnapshot = z.infer<typeof mockQuestionSnapshot>;
export type MockAnswers = z.infer<typeof mockAnswers>;
export type TopicRubric = { topic: string; earned: number; possible: number };

function topicKey(topic: string) {
  return normalizeSearch(topic).trim().replace(/\s+/gu, " ") || topic;
}

export function gradeMockExam(questions: MockQuestionSnapshot[], answers: MockAnswers) {
  if (!questions.length || questions.length > mockQuestionLimit || answers.length !== questions.length)
    throw new RangeError("The answers must match the mock exam.");

  const topics = new Map<string, TopicRubric>();
  const items = questions.map((question, index) => {
    const choice = answers[index];
    if (choice !== null && (!Number.isInteger(choice) || choice < 0 || choice >= question.choices.length))
      throw new RangeError("The selected answer is not an available choice.");
    const earned = choice === question.correct_choice ? question.points : 0;
    const key = topicKey(question.topic);
    const total = topics.get(key) ?? { topic: question.topic, earned: 0, possible: 0 };
    total.earned += earned;
    total.possible += question.points;
    topics.set(key, total);
    return { card_id: question.card_id, choice, correct_choice: question.correct_choice, earned, possible: question.points };
  });
  return {
    earned: items.reduce((sum, item) => sum + item.earned, 0),
    possible: items.reduce((sum, item) => sum + item.possible, 0),
    unanswered: answers.filter((choice) => choice === null).length,
    topics: [...topics.values()].sort(compareTopicGaps),
    items,
  };
}

function compareTopicGaps(left: TopicRubric, right: TopicRubric) {
  const missedLeft = left.possible - left.earned;
  const missedRight = right.possible - right.earned;
  return missedRight * left.possible - missedLeft * right.possible || missedRight - missedLeft;
}

const planDate = z.iso.date();
const maxRevisionSessions = 14;
const dayMs = 86_400_000;

export function planMockExamRevision(topics: TopicRubric[], startDay: string, targetDay: string) {
  const start = Date.parse(planDate.parse(startDay) + "T00:00:00Z");
  const target = Date.parse(planDate.parse(targetDay) + "T00:00:00Z");
  const days = (target - start) / dayMs;
  if (days < 1) throw new RangeError("Choose an exam date after the start day.");

  const priorities = topics.filter(({ earned, possible }) => earned < possible).sort(compareTopicGaps);
  if (!priorities.length) return { sessions: [], remaining_topics: [] };
  const sessionCount = Math.min(days, maxRevisionSessions);
  const sessions = Array.from({ length: sessionCount }, (_, index) => ({
    day: shiftStudyDay(startDay, Math.floor(index * days / sessionCount)),
    ...priorities[index % priorities.length],
  }));
  return {
    sessions,
    remaining_topics: priorities.slice(sessionCount).map(({ topic }) => topic),
  };
}
