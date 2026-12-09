import { expect, test } from "@playwright/test";
import { defaultPreferences } from "../../packages/core/index";
import type { ExerciseMatchResult } from "../../packages/core/exercise-tutor";
import type { StudyCard, StudyCreateInput, StudyEditInput, StudyReviewEvent, StudyReviewInput } from "../../packages/core/study";

const courseId = "vision";
const quizId = "cee7657f-cf81-4872-b288-e7d4a0e3c181";
const flashcardId = "cee7657f-cf81-4872-b288-e7d4a0e3c182";
const today = "2026-10-25";
const due = "2026-10-26";
const createdAt = "2026-10-25T10:00:00.000Z";
const source = { document_id: "notes", revision_id: null, saved_index: 2, page: 17,
  name: "Projection notes", quote: "Scale changes with depth in perspective projection." } as const;
const exercise = "What affects scale in perspective projection?";
const improvedPrompt = "What determines apparent size in perspective projection?";

test("Study saves a cited card, retries reviews idempotently and shows source and history", async ({ page }) => {
  const quiz: StudyCard = { id: quizId, course_id: courseId, source,
    content: { kind: "quiz", prompt: "Choose the model with depth-dependent scale", topic: "Projection",
      choices: ["Perspective projection", "Orthographic projection"], correct_choice: 0, explanation: "Depth changes apparent size." },
    box: 0, due_day: today, archived: false, version: 1, created_at: createdAt, updated_at: createdAt,
  };
  const cards = new Map<string, StudyCard>([[quizId, quiz]]);
  const reviews = new Map<string, StudyReviewEvent>();
  const flashcardSubmissions: StudyReviewInput[] = [];
  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    if (path === "/api/me") return route.fulfill({ json: { email: "study@example.test" } });
    if (path === "/api/data") return route.fulfill({ json: {
      courses: [{ id: courseId, name: "Computer Vision", code: "CV", color: "sage" }],
      items: [], actions: [], sources: [], changes: [], preferences: defaultPreferences,
    } });
    if (path === "/api/assistant/status") return route.fulfill({ json: { ready: false } });
    if (path === "/api/tutor/match") {
      expect(request.postDataJSON()).toEqual({ course_id: courseId, exercise });
      const match: ExerciseMatchResult = {
        status: "matched", partial: false, evidence: [{ ...source, matched_terms: ["depth", "scale"] }],
      };
      return route.fulfill({ json: match });
    }
    if (path === "/api/study") {
      expect(url.searchParams.get("course_id")).toBe(courseId);
      return route.fulfill({ json: { today, cards: [...cards.values()] } });
    }
    if (path === "/api/study/mastery") {
      expect(url.searchParams.get("course_id")).toBe(courseId);
      const active = [...cards.values()].filter((card) => !card.archived);
      const reviewed = [...reviews.values()].filter((review) => active.some((card) => card.id === review.card_id));
      return route.fulfill({ json: { window_days: 30, minimum_cards: 3, topics: [{
        topic: "Projection", active_cards: active.length, reviewed_cards: reviewed.length,
        remembered_cards: reviewed.filter((review) => review.outcome === "remembered").length, percent: null,
      }] } });
    }
    if (path === "/api/study/cards") {
      const { source: cited, course_id, content } = request.postDataJSON() as StudyCreateInput;
      expect(request.method()).toBe("POST");
      expect(cited).toMatchObject(source);
      expect(course_id).toBe(courseId);
      expect(content).toEqual({ kind: "flashcard", topic: "Projection", prompt: exercise, answer: "Depth" });
      const flashcard: StudyCard = { ...quiz, id: flashcardId, content };
      cards.set(flashcardId, flashcard);
      return route.fulfill({ status: 201, json: flashcard });
    }
    if (path === `/api/study/cards/${flashcardId}`) {
      expect(request.method()).toBe("PATCH");
      const input = request.postDataJSON() as StudyEditInput;
      const card = cards.get(flashcardId)!;
      expect(input.expected_version).toBe(card.version);
      expect(input.source).toEqual(source);
      expect(input.content.prompt).toBe(improvedPrompt);
      const saved = { ...card, content: input.content, version: card.version + 1 };
      cards.set(card.id, saved);
      return route.fulfill({ json: saved });
    }
    if (path === `/api/study/cards/${flashcardId}/archive`) {
      const { expected_version, archived } = request.postDataJSON();
      const card = cards.get(flashcardId)!;
      expect(expected_version).toBe(card.version);
      const saved = { ...card, archived, version: card.version + 1 };
      cards.set(card.id, saved);
      return route.fulfill({ json: saved });
    }
    const reviewPath = /^\/api\/study\/cards\/([^/]+)\/reviews$/.exec(path);
    if (reviewPath) {
      const card = cards.get(reviewPath[1])!;
      if (request.method() === "GET") return route.fulfill({ json: {
        reviews: [...reviews.values()].filter((review) => review.card_id === card.id),
      } });
      const input = request.postDataJSON() as StudyReviewInput;
      if (input.response.kind === "flashcard") flashcardSubmissions.push(input);
      const replay = reviews.get(input.id);
      if (replay) return route.fulfill({ json: { card, review: replay } });
      expect(input.expected_version).toBe(card.version);
      if (input.response.kind === "quiz") expect(input.response.choice).toBe(1);
      const outcome = input.response.kind === "flashcard" ? input.response.outcome : "again";
      const box = outcome === "remembered" ? 1 : 0;
      const review: StudyReviewEvent = { id: input.id, card_id: card.id, outcome,
        choice: input.response.kind === "quiz" ? input.response.choice : null,
        reviewed_at: createdAt, review_day: today, due_day: due, box, interval_days: 1,
      };
      const saved: StudyCard = { ...card, box, due_day: due, version: card.version + 1 };
      cards.set(card.id, saved);
      reviews.set(input.id, review);
      if (input.response.kind === "flashcard") return route.abort("failed");
      return route.fulfill({ json: { card: saved, review } });
    }
    if (path === "/api/library") return route.fulfill({ json: { documents: [
      { id: "notes", name: source.name, course_id: courseId, kind: "material", source_url: "",
        available: true, created_at: createdAt, revisions: [] },
    ] } });
    if (path === "/api/library/materials/notes/pages") {
      expect(url.search).toBe("?index=2");
      return route.fulfill({ json: { index: 2, page_count: 2, page: { page: 17, text: source.quote } } });
    }
    return route.fulfill({ json: [] });
  });

  await page.goto("/");
  await page.getByRole("navigation").getByRole("button", { name: "Assistant", exact: true }).click();
  await page.getByLabel("Module", { exact: true }).selectOption(courseId);
  await page.getByText("Practice an exercise", { exact: true }).click();
  await page.getByLabel("Exercise text").fill(exercise);
  await page.getByRole("button", { name: "Find matching course material" }).click();
  await page.getByRole("button", { name: "Create study card" }).click();
  await expect(page.getByRole("heading", { name: "Study", exact: true })).toBeVisible();
  await expect(page.getByLabel("Study prompt")).toHaveValue(exercise);
  await expect(page.getByText(source.quote, { exact: true })).toBeVisible();
  await page.getByLabel("Study topic").fill("Projection");
  await page.getByLabel("Answer", { exact: true }).fill("Depth");
  await page.getByRole("button", { name: "Save study card" }).click();

  const review = page.getByRole("button", { name: "Review card", exact: true });
  const cardRow = (prompt: string) => page.getByRole("listitem").filter({ has: page.getByRole("heading", { name: prompt, exact: true }) });
  await cardRow(exercise).getByRole("button", { name: "Edit study card" }).click();
  await page.getByLabel("Study prompt").fill(improvedPrompt);
  await page.getByRole("button", { name: "Save study card" }).click();
  await cardRow(improvedPrompt).getByRole("button", { name: "Review card", exact: true }).click();
  await expect(page.getByText("Depth", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Reveal answer" }).click();
  await expect(page.getByText("Depth", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Remembered" }).click();
  await expect(page.getByRole("button", { name: "Retry review" })).toBeVisible();
  await page.getByRole("button", { name: "Retry review" }).click();
  await expect(page.getByText("Next review · 26 Oct 2026", { exact: true })).toBeVisible();
  expect(flashcardSubmissions).toHaveLength(2);
  expect(flashcardSubmissions[1]).toEqual(flashcardSubmissions[0]);
  await page.getByRole("button", { name: "Close review" }).click();
  await expect(cardRow(improvedPrompt)).toHaveCount(0);

  await review.click();
  await expect(page.getByRole("button", { name: "Check answer" })).toBeDisabled();
  await page.getByRole("radio", { name: "Orthographic projection" }).check();
  await page.getByRole("button", { name: "Check answer" }).click();
  await expect(page.getByText("Incorrect answer", { exact: true })).toBeVisible();
  await expect(page.getByText("Correct choice · Perspective projection", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Close review" }).click();
  const mastery = page.getByRole("region", { name: "Topic recall estimates" });
  await expect(mastery.getByText("Reviewed 2 of 2 active cards. Remembered 1.")).toBeVisible();
  await expect(mastery.getByText("More reviews needed for an estimate.")).toBeVisible();
  await expect(mastery.getByText("Recent recall estimate", { exact: false })).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 840 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.getByRole("button", { name: "Active cards" }).click();
  await cardRow(improvedPrompt).getByRole("button", { name: "Archive study card" }).click();
  await expect(cardRow(improvedPrompt)).toHaveCount(0);
  await expect(mastery.getByText("Reviewed 1 of 1 active cards. Remembered 0.")).toBeVisible();
  await page.getByRole("button", { name: "Archived cards" }).click();
  await cardRow(improvedPrompt).getByRole("button", { name: "Review history" }).click();
  await expect(page.getByText("Remembered", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Close history" }).click();
  await cardRow(improvedPrompt).getByRole("button", { name: "Restore study card" }).click();
  await expect(cardRow(improvedPrompt)).toHaveCount(0);
  await page.getByRole("button", { name: "Active cards" }).click();
  await cardRow(improvedPrompt).getByRole("button", { name: "Read cited page" }).click();
  await expect(page.getByRole("heading", { name: "Text from original page 17" })).toBeVisible();
  await expect(page.getByText(source.quote, { exact: true })).toBeVisible();
});

test("keyboard review at 320px reveals without grading and returns to an empty due list", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  const card: StudyCard = { id: flashcardId, course_id: courseId, source,
    content: { kind: "flashcard", topic: "Projection", prompt: exercise, answer: "Depth changes apparent size." },
    box: 0, due_day: today, archived: false, version: 1, created_at: createdAt, updated_at: createdAt };
  const writes: StudyReviewInput[] = [];
  let release!: () => void;
  const paused = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/api/**", async route => {
    const req = route.request(), path = new URL(req.url()).pathname;
    if (path === "/api/me") return route.fulfill({ json: { email: "study@example.test" } });
    if (path === "/api/data") return route.fulfill({ json: {
      courses: [{ id: courseId, name: "Computer Vision", code: "CV", color: "sage" }],
      items: [], actions: [], sources: [], changes: [], preferences: defaultPreferences,
    } });
    if (path === "/api/study") return route.fulfill({ json: { today, cards: [card] } });
    if (path === "/api/study/mastery") return route.fulfill({ json: { window_days: 30, minimum_cards: 3, topics: [] } });
    if (path === `/api/study/cards/${flashcardId}/reviews` && req.method() === "POST") {
      const input = req.postDataJSON() as StudyReviewInput;
      writes.push(input);
      await paused;
      return route.fulfill({ json: { card: { ...card, due_day: due, version: 2, box: 1 },
        review: { id: input.id, card_id: card.id, outcome: "remembered", choice: null, reviewed_at: createdAt,
          review_day: today, due_day: due, box: 1, interval_days: 1 } } });
    }
    return route.fulfill({ status: 404 });
  });
  const tabTo = async (target: ReturnType<typeof page.getByRole>, key = "Tab") => {
    await expect(target).toBeVisible();
    for (let i = 0; i < 50; i++) {
      await page.keyboard.press(key);
      if (await target.evaluate(node => node === document.activeElement)) return;
    }
    await expect(target).toBeFocused();
  };
  await page.goto("/");
  await tabTo(page.getByRole("button", { name: "Open navigation" }));
  await page.keyboard.press("Enter");
  await tabTo(page.getByRole("navigation").getByRole("button", { name: "Study", exact: true }), "Shift+Tab");
  await page.keyboard.press("Enter");
  await tabTo(page.getByRole("button", { name: "Review card", exact: true }));
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Review flashcard" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Reveal answer" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByText("Depth changes apparent size.", { exact: true })).toBeFocused();
  await page.keyboard.press("Enter"); // Reading an answer must not accidentally submit a grade.
  expect(writes).toHaveLength(0);
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Review again" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Hard", exact: true })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByText("Saving review…")).toBeFocused();
  await page.keyboard.press("Enter");
  release();
  await expect(page.getByRole("status").filter({ hasText: "Next review" })).toBeFocused();
  expect(writes).toHaveLength(1);
  expect(writes[0]).toMatchObject({ expected_version: 1, response: { kind: "flashcard", outcome: "remembered", grade: "hard" } });
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Close review" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Study cards" })).toBeFocused();
  await expect(page.getByText("No cards in this view.")).toBeVisible();
});
