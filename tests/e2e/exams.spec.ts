import { expect, test } from "@playwright/test";
import { defaultPreferences } from "../../packages/core/index";
import type { LibraryDocument } from "../../packages/core/library";
import type { MockExamBuildResult, MockExamResult } from "../../packages/core/mock-exams";
import type { PastExam } from "../../packages/core/past-exams";
import type { StudyCard } from "../../packages/core/study";

const courseId = "vision";
const today = "2026-10-25";
const quizId = "cee7657f-cf81-4872-b288-e7d4a0e3c181";
const secondQuizId = "cee7657f-cf81-4872-b288-e7d4a0e3c182";
const examId = "cee7657f-cf81-4872-b288-e7d4a0e3c183";
const addedExamId = "cee7657f-cf81-4872-b288-e7d4a0e3c184";
const revisionId = "revision-1";
const createdAt = "2026-10-25T10:00:00.000Z";
const documentId = "notes";
const source = {
  document_id: documentId, revision_id: null, saved_index: 2, page: 17,
  name: "Algorithms notes", quote: "Induction proves a statement for every natural number.",
} as const;

function quiz(id: string, topic: string, prompt: string, choices: string[]): StudyCard {
  return {
    id, course_id: courseId, source,
    content: { kind: "quiz", prompt, topic, choices, correct_choice: 0, explanation: "Shown after grading." },
    box: 0, due_day: today, archived: false, version: 1, created_at: createdAt, updated_at: createdAt,
  };
}

function exam(id: string, title: string, archived = false): PastExam {
  return {
    id, course_id: courseId, revision_id: revisionId, page: 12, title,
    sitting_day: "2026-02-10", provenance_note: "Official exam archive",
    document_id: documentId, source_name: "Algorithms notes.pdf", source_url: "https://example.test/notes.pdf",
    sha256: "a".repeat(64), available: true, archived, version: 1,
    created_at: createdAt, updated_at: createdAt,
  };
}

test("Exams indexes a past exam, grades a cited mock exam and plans revision", async ({ page }) => {
  const documents: LibraryDocument[] = [{
    id: documentId, course_id: courseId, name: "Algorithms notes.pdf",
    source_url: "https://example.test/notes.pdf", created_at: createdAt, kind: "pdf", available: true,
    revisions: [{
      id: revisionId, name: "Algorithms notes.pdf", source_url: "https://example.test/notes.pdf",
      sha256: "a".repeat(64), byte_length: 1024, page_count: 40, created_at: createdAt, text_indexed: true,
    }],
  }];
  const cards = [
    quiz(quizId, "Graphs", "Which traversal visits all neighbours first?", ["Breadth-first search", "Depth-first search"]),
    quiz(secondQuizId, "Induction", "What proves a statement for every natural number?", ["Induction", "Contradiction"]),
  ];
  const exams = [exam(examId, "Algorithms midterm 2025")];
  const built: MockExamBuildResult = {
    questions: cards.flatMap((card, index) => card.content.kind === "quiz" ? [{
      card_id: card.id, version: card.version, points: index === 0 ? 4 : 2, source,
      topic: card.content.topic, prompt: card.content.prompt, choices: card.content.choices,
    }] : []),
  };
  const graded: MockExamResult = {
    earned: 4, possible: 6, unanswered: 1,
    topics: [
      { topic: "Induction", earned: 0, possible: 2 },
      { topic: "Graphs", earned: 4, possible: 4 },
    ],
    items: [
      { card_id: quizId, choice: 0, correct_choice: 0, earned: 4, possible: 4 },
      { card_id: secondQuizId, choice: null, correct_choice: 0, earned: 0, possible: 2 },
    ],
  };

  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    if (path === "/api/me") return route.fulfill({ json: { email: "exams@example.test" } });
    if (path === "/api/data") return route.fulfill({ json: {
      courses: [{ id: courseId, name: "Algorithms", code: "ALG", color: "sage" }],
      items: [], actions: [], sources: [], changes: [], preferences: defaultPreferences,
    } });
    if (path === "/api/assistant/status") return route.fulfill({ json: { ready: false } });
    if (path === "/api/library") {
      expect(url.searchParams.get("course_id")).toBe(courseId);
      return route.fulfill({ json: { documents } });
    }
    if (path === "/api/study") {
      expect(url.searchParams.get("course_id")).toBe(courseId);
      return route.fulfill({ json: { today, cards } });
    }
    if (path === "/api/study/exams" && request.method() === "GET") {
      expect(url.searchParams.get("course_id")).toBe(courseId);
      return route.fulfill({ json: { exams } });
    }
    if (path === "/api/study/exams" && request.method() === "POST") {
      expect(request.postDataJSON()).toEqual({
        course_id: courseId, revision_id: revisionId, page: 1, title: "Algorithms midterm 2026",
        sitting_day: "2026-02-11", provenance_note: "Official exam archive",
      });
      const saved = { ...exam(addedExamId, "Algorithms midterm 2026"), sitting_day: "2026-02-11" };
      exams.unshift(saved);
      return route.fulfill({ status: 201, json: saved });
    }
    if (path === "/api/study/mock") {
      expect(request.postDataJSON()).toEqual({
        course_id: courseId,
        questions: [{ card_id: quizId, points: 4 }, { card_id: secondQuizId, points: 2 }],
      });
      return route.fulfill({ json: built });
    }
    if (path === "/api/study/mock/grade") {
      const submission = request.postDataJSON();
      expect(submission.course_id).toBe(courseId);
      expect(submission.answers).toEqual([0, null]);
      return route.fulfill({ json: graded });
    }
    return route.abort();
  });

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.getByRole("navigation").getByRole("button", { name: "Exams" }).click();

  await expect(page.getByRole("heading", { level: 1, name: "Exams" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Algorithms midterm 2025" })).toBeVisible();
  await expect(page.getByText("Original available", { exact: true })).toBeVisible();

  await page.getByText("Add a past exam", { exact: true }).click();
  await page.getByLabel("Exam title").fill("Algorithms midterm 2026");
  await page.getByLabel("Sitting date (optional)").fill("2026-02-11");
  await page.getByLabel("Provenance note").fill("Official exam archive");
  await page.getByRole("button", { name: "Index past exam" }).click();

  await expect(page.getByText("Past exam added to the index.", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Algorithms midterm 2026" })).toBeVisible();

  await page.locator(".mock-card-list li").nth(0).getByLabel("Points").fill("4");
  await page.locator(".mock-card-list li").nth(1).getByLabel("Points").fill("2");
  await page.getByRole("button", { name: "Build mock exam" }).click();
  await expect(page.getByText("Question 1 · 4 points", { exact: true })).toBeVisible();
  const questions = page.locator(".mock-question");
  await expect(questions).toHaveCount(2);
  await questions.nth(0).getByRole("radio").first().check();
  await page.getByRole("button", { name: "Submit mock exam" }).click();

  await expect(page.getByText("Score · 4 of 6", { exact: true })).toBeVisible();
  await expect(page.getByText("1 unanswered", { exact: true })).toBeVisible();
  await expect(page.getByText("0 of 2 points", { exact: true })).toBeVisible();

  await page.getByLabel("Exam date").fill("2026-10-30");
  await page.getByRole("button", { name: "Plan revision" }).click();
  await expect(page.locator(".mock-plan-list li")).toHaveCount(5);
  await expect(page.getByRole("heading", { name: "Revision plan" })).toBeVisible();
});
