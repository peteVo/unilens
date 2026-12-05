import { expect, it } from "vitest";
import { gradeMockExam, mockQuestionSnapshot, planMockExamRevision } from "../packages/core/mock-exams";

const source = { document_id: "notes", revision_id: "ready-revision", name: "Synthetic exam.pdf",
  page: 4, saved_index: null, quote: "Original synthetic exercise statement." };

function question(card_id: string, topic: string, points: number) {
  return mockQuestionSnapshot.parse({ kind: "quiz", card_id, topic, points, source,
    prompt: "Choose an option.", choices: ["A", "B"], correct_choice: 1, explanation: "" });
}

it("scores question weights, separates unanswered items and groups multilingual topics", () => {
  const questions = [
    question("00000000-0000-4000-8000-000000000001", "Đồ thị", 4),
    question("00000000-0000-4000-8000-000000000002", "do thi", 2),
    question("00000000-0000-4000-8000-000000000003", "Induktion", 3),
  ];
  const result = gradeMockExam(questions, [1, null, 0]);
  expect(result).toMatchObject({
    earned: 4, possible: 9, unanswered: 1,
    topics: [{ topic: "Induktion", earned: 0, possible: 3 }, { topic: "Đồ thị", earned: 4, possible: 6 }],
    items: [{ choice: 1, earned: 4, possible: 4 }, { choice: null, earned: 0, possible: 2 },
      { choice: 0, correct_choice: 1, earned: 0, possible: 3 }],
  });
  expect(() => gradeMockExam(questions, [1, 0])).toThrow(RangeError);
  expect(() => gradeMockExam(questions, [1, 2, null])).toThrow(RangeError);
});

it("orders revision gaps and schedules only dates before the exam", () => {
  const topics = [
    { topic: "Graphs", earned: 9, possible: 10 },
    { topic: "Induction", earned: 0, possible: 3 },
    { topic: "Signals", earned: 0, possible: 6 },
    { topic: "Algebra", earned: 3, possible: 3 },
  ];
  const plan = planMockExamRevision(topics, "2026-03-28", "2026-03-30");
  expect(plan.sessions.map(({ day, topic }) => [day, topic])).toEqual([
    ["2026-03-28", "Signals"], ["2026-03-29", "Induction"],
  ]);
  expect(plan.remaining_topics).toEqual(["Graphs"]);
  const longer = planMockExamRevision(topics, "2026-10-25", "2027-01-03");
  expect(longer.sessions).toHaveLength(14);
  expect(new Set(longer.sessions.map(({ day }) => day)).size).toBe(14);
  expect(longer.sessions.every(({ day }) => day < "2027-01-03")).toBe(true);
  expect(planMockExamRevision([topics[3]], "2026-03-28", "2026-03-30").sessions).toEqual([]);
  expect(() => planMockExamRevision(topics, "2026-03-28", "2026-03-28")).toThrow(RangeError);
});
