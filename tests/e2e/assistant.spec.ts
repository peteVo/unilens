import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { test, expect } from "@playwright/test";
import { defaultPreferences } from "../../packages/core/index";
import { assistantStreamType, type AssistantStreamEvent } from "../../packages/core/assistant-stream";
import type { ExternalCourseConsent, ExternalCourseInput, ExternalCourseReview } from "../../packages/core/external-course";
import type { ExerciseMatchInput, ExerciseMatchResult } from "../../packages/core/exercise-tutor";
import type { ExerciseGuidanceInput, ExerciseGuidanceResult } from "../../packages/core/exercise-guidance";

test("course assistant saves PDF pages, cites material, handles missing evidence and engine outages", async ({
  page,
}) => {
  let materials: any[] = [],
    ready = true,
    unsupported = false;
  const pendingQuestion = "Explain this exercise before the answer is ready.";
  const streamedQuestion = "What does the exercise say?";
  const invalidStreamQuestion = "Try a response with two terminal frames.";
  await page.addInitScript((question) => {
    const fetchResponse = window.fetch;
    window.fetch = async (input, init) => {
      const response = await fetchResponse(input, init);
      if (input !== "/api/assistant/ask" || typeof init?.body !== "string" ||
          JSON.parse(init.body).question !== question) return response;
      // Deliver the fixture's progress frame first and release its terminal frame from the test.
      const wire = await response.text();
      const boundary = wire.indexOf("\n") + 1;
      const encoder = new TextEncoder();
      return new Response(new ReadableStream({
        start(stream) {
          stream.enqueue(encoder.encode(wire.slice(0, boundary)));
          window.addEventListener("unilens-fixture-finish-answer", () => {
            stream.enqueue(encoder.encode(wire.slice(boundary)));
            stream.close();
          }, { once: true });
        },
      }), { headers: response.headers, status: response.status });
    };
  }, streamedQuestion);
  let releasePending!: () => void;
  let finishPending!: () => void;
  const pendingRelease = new Promise<void>((resolve) => { releasePending = resolve; });
  const pendingFinished = new Promise<void>((resolve) => { finishPending = resolve; });
  await page.route("**/api/me", (r) =>
    r.fulfill({ json: { email: "assistant@test.invalid" } }),
  );
  await page.route("**/api/data", (r) =>
    r.fulfill({
      json: {
        courses: [{ id: "c", name: "Networks", code: "NET", color: "sage" }],
        items: [],
        actions: [],
        sources: [],
        changes: [],
        preferences: defaultPreferences,
      },
    }),
  );
  await page.route("**/api/materials", async (r) => {
    if (r.request().method() === "POST") {
      const body = r.request().postDataJSON();
      materials.push({ ...body, id: "m", created_at: "2026-10-17" });
      await r.fulfill({ json: { id: "m", existing: false } });
    } else await r.fulfill({ json: materials.map(({ pages, ...m }) => m) });
  });
  await page.route("**/api/materials/candidates", (r) =>
    r.fulfill({ json: [] }),
  );
  await page.route("**/api/materials/issues", (r) => r.fulfill({ json: [] }));
  await page.route("**/api/assistant/status", (r) =>
    r.fulfill({ json: { ready } }),
  );
  await page.route("**/api/assistant/external/status", (r) => r.fulfill({ json: { enabled: false } }));
  await page.route("**/api/assistant/ask", async (r) => {
    const request = r.request().postDataJSON();
    expect(request.course_id).toBe("c");
    expect(r.request().headers().accept).toBe(assistantStreamType);
    if (request.question === pendingQuestion) {
      await pendingRelease;
      try {
        await r.fulfill({ json: { answer: "Late fixture answer", supported: true, citations: [] } })
          .catch(() => undefined);
      } finally {
        finishPending();
      }
      return;
    }
    if (unsupported) {
      await r.fulfill({ json: { answer: "", supported: false, citations: [] } });
      return;
    }
    const terminal: AssistantStreamEvent = {
      kind: "answer",
      value: {
        answer: "The exercise is described on page 1 [1].",
        supported: true,
        citations: [{
          id: "1",
          name: materials[0].name,
          page: 1,
          quote: materials[0].pages[0].text.slice(0, 80),
          source_url: "",
          material_id: "m",
          text: "",
          ocr: true,
        }],
      },
    };
    const events: AssistantStreamEvent[] = [{ kind: "progress", characters: 42 }, terminal];
    if (request.question === invalidStreamQuestion) events.push(terminal);
    await r.fulfill({
      contentType: assistantStreamType + "; charset=utf-8",
      body: events.map((event) => JSON.stringify(event) + "\n").join(""),
    });
  });
  await page.goto("/");
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Assistant", exact: true })
    .click();
  await page.getByLabel("Module", { exact: true }).selectOption("c");
  await expect(
    page.getByRole("button", { name: "Ask local AI", exact: true }),
  ).toBeDisabled();
  await page.getByText("Add course material", { exact: true }).click();
  await page
    .getByLabel("Course PDF", { exact: true })
    .setInputFiles("tests/fixtures/exercise.pdf");
  await expect(page.getByLabel("Material title")).toHaveValue("exercise.pdf");
  await page
    .getByRole("button", { name: "Save material", exact: true })
    .click();
  await expect(
    page.getByText("Material saved for this module.", { exact: true }),
  ).toBeVisible();
  expect(materials[0].pages[0].page).toBe(1);
  const question = page.getByLabel("Your question");
  const ask = page.getByRole("button", { name: "Ask local AI", exact: true });
  try {
    await question.fill(pendingQuestion);
    await expect(page.getByRole("button", { name: "Preview for OpenAI" })).toHaveCount(0);
    const started = page.waitForRequest("**/api/assistant/ask");
    await ask.click();
    const pending = await started;
    const cancel = page.getByRole("button", { name: "Cancel question", exact: true });
    await expect(cancel).toBeFocused();
    const aborted = page.waitForEvent("requestfailed", { predicate: (request) => request === pending });
    await cancel.press("Enter");
    await aborted;
    await expect(question).toBeFocused();
    await expect(question).toHaveValue(pendingQuestion);
    await expect(cancel).toHaveCount(0);
    await expect(page.getByRole("alert")).toHaveCount(0);

    await question.fill(streamedQuestion);
    await ask.click();
    await expect(page.getByText("Preparing an answer from the source excerpts…", { exact: true })).toBeVisible();
    await expect(page.getByRole("region", { name: "Course answer" })).toHaveCount(0);
    await page.evaluate(() => window.dispatchEvent(new Event("unilens-fixture-finish-answer")));
    await expect(page.getByRole("region", { name: "Course answer" }))
      .toContainText("exercise.pdf · Page 1");
    releasePending();
    await pendingFinished;
    await expect(page.getByText("Late fixture answer", { exact: true })).toHaveCount(0);
    await expect(page.getByRole("alert")).toHaveCount(0);
  } finally {
    releasePending();
  }
  await expect(
    page.getByText("OCR-derived text · check the original page", {
      exact: false,
    }),
  ).toBeVisible();
  await question.fill(invalidStreamQuestion);
  await ask.click();
  await expect(page.getByRole("alert")).toHaveText("An answer could not be verified. Try asking again.");
  await expect(page.getByRole("region", { name: "Course answer" })).toHaveCount(0);
  unsupported = true;
  await page.getByLabel("Your question").fill("What is not in the material?");
  await page.getByRole("button", { name: "Ask local AI", exact: true }).click();
  await expect(
    page.getByRole("region", { name: "Course answer" }),
  ).toContainText("do not establish an answer");
  ready = false;
  await page.getByRole("button", { name: "Check local AI" }).click();
  await expect(
    page.getByRole("button", { name: "Ask local AI", exact: true }),
  ).toBeDisabled();
  await expect(
    page.getByText("Local AI is not ready.", { exact: false }),
  ).toBeVisible();
  for (const width of [320, 375, 414, 768]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  }
  await page.reload();
  await page.setViewportSize({ width: 1280, height: 900 });
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Assistant", exact: true })
    .click();
  await page.getByLabel("Module", { exact: true }).selectOption("c");
  await expect(page.getByText("exercise.pdf", { exact: true })).toBeVisible();
});

test("automatic material shows availability and reviews a suggested date without silently adding a task", async ({
  page,
}) => {
  await page.route("**/api/me", (r) =>
    r.fulfill({ json: { email: "local@test.invalid" } }),
  );
  const candidate = {
    course_id: "c",
    title: "Deadline candidate · Sheet.pdf",
    deadline: "2026-10-22T12:00:00.000Z",
    evidence: "Abgabe bis zum 22.10.2026 um 14:00",
    page: 2,
    document: "Sheet.pdf",
    source_url: "",
    document_name: "Sheet.pdf",
    document_hash: "a".repeat(64),
    document_key: "b".repeat(64),
    ocr: true,
  };
  await page.route("**/api/data", (r) =>
    r.fulfill({
      json: {
        courses: [{ id: "c", name: "Networks", code: "NET", color: "sage" }],
        items: [
          {
            id: "existing",
            course_id: "c",
            title: "Sheet already saved",
            kind: "assignment",
            starts_at: candidate.deadline,
            ends_at: null,
            all_day: false,
            status: "open",
            verification: "confirmed",
            description: "",
            evidence: "",
            source_url: "",
          },
        ],
        actions: [],
        sources: [],
        changes: [],
        preferences: defaultPreferences,
      },
    }),
  );
  await page.route("**/api/materials", (r) =>
    r.fulfill({
      json: [
        {
          id: "m",
          course_id: "c",
          name: "Sheet.pdf",
          source_url: "",
          created_at: "2026-10-18",
          synced: 1,
          available: 0,
          ocr: 1,
        },
      ],
    }),
  );
  await page.route("**/api/materials/candidates", (r) =>
    r.fulfill({ json: [candidate] }),
  );
  await page.route("**/api/materials/issues", (r) =>
    r.fulfill({
      json: [
        {
          source_name: "Local files · Networks",
          relative_path: "scanned.pdf",
          state: "unreadable",
          issue: "ocr_incomplete",
        },
        {
          source_name: "Local files · Networks",
          relative_path: "renderer-needed.pdf",
          state: "unreadable",
          issue: "renderer_unavailable",
        },
        {
          source_name: "Local files · Networks",
          relative_path: "Long scan.pdf",
          state: "unreadable",
          issue: "indexing",
          pages_done: 10,
          pages_total: 201,
        },
        {
          source_name: "Local files · Networks",
          relative_path: "Queued scan.pdf",
          state: "unreadable",
          issue: "indexing",
          pages_done: 0,
          pages_total: 0,
        },
      ],
    }),
  );
  await page.route("**/api/assistant/status", (r) =>
    r.fulfill({ json: { ready: true } }),
  );
  let writes = 0;
  await page.route("**/api/items", (r) => {
    writes++;
    return r.fulfill({ json: { id: "i" } });
  });
  await page.goto("/");
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Assistant", exact: true })
    .click();
  await page.getByLabel("Module", { exact: true }).selectOption("c");
  await expect(
    page.getByText("Local PDF unavailable · excluded from answers"),
  ).toBeVisible();
  await page.getByText("PDFs needing attention (2)", { exact: true }).click();
  await expect(page.getByText("scanned.pdf", { exact: true })).toBeVisible();
  await expect(
    page.getByText("Partial text was rejected", { exact: false }),
  ).toBeVisible();
  await expect(
    page.getByText("On Linux, install Poppler and util-linux", { exact: false }),
  ).toBeVisible();
  await expect(
    page.getByRole("region", { name: "PDF import progress" }),
  ).toContainText("Pages processed: 10 of 201");
  await expect(
    page.getByRole("region", { name: "PDF import progress" }),
  ).toContainText("Waiting for the next import pass.");
  await expect(
    page.getByText("Contains OCR-derived text", { exact: false }),
  ).toBeVisible();
  await expect(
    page.getByText("OCR-derived date", { exact: false }),
  ).toBeVisible();
  await expect(
    page.getByText("0 readable documents for this module", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Missing file: run Sync-my-L2P", { exact: false }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Ask local AI", exact: true }),
  ).toBeDisabled();
  await expect(
    page.getByRole("button", { name: "Remove material Sheet.pdf" }),
  ).toHaveCount(0);
  const sameDay = page.getByLabel(
    "Tasks already saved for this module on this day",
  );
  await expect(sameDay).toContainText("Sheet already saved");
  await sameDay.selectOption("existing");
  await page.getByRole("button", { name: "Review date", exact: true }).click();
  await expect(page.getByRole("dialog")).toContainText(candidate.evidence);
  await expect(
    page.getByRole("dialog").getByLabel("Title", { exact: true }),
  ).toHaveValue("Sheet already saved");
  expect(writes).toBe(0);
});

test("returning to Assistant refreshes material coverage and local AI readiness without a reload", async ({
  page,
}) => {
  let resumed = false;
  await page.route("**/api/**", (r) => {
    const path = new URL(r.request().url()).pathname;
    const json =
      path === "/api/me"
        ? { email: "resume@test.invalid" }
        : path === "/api/data"
          ? {
              courses: [{ id: "c", name: "Vision", code: "CV", color: "sage" }],
              items: [],
              sources: [],
              changes: [],
              preferences: defaultPreferences,
            }
          : path === "/api/assistant/status"
            ? { ready: resumed }
            : path === "/api/materials" && resumed
              ? [
                  {
                    id: "m",
                    course_id: "c",
                    name: "New lecture.pdf",
                    synced: 1,
                    available: 1,
                  },
                ]
              : [];
    return r.fulfill({ json });
  });
  await page.goto("/");
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Assistant", exact: true })
    .click();
  await page.getByLabel("Module", { exact: true }).selectOption("c");
  await page.getByLabel("Your question").fill("Explain segmentation");
  const ask = page.getByRole("button", { name: "Ask local AI", exact: true });
  await expect(ask).toBeDisabled();
  await expect(
    page.getByText("0 readable documents for this module", { exact: true }),
  ).toBeVisible();
  resumed = true;
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(ask).toBeEnabled();
  await expect(
    page.getByText("1 readable documents for this module", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("New lecture.pdf", { exact: true }),
  ).toBeVisible();
  await page.getByText("Material coverage by module", { exact: true }).click();
  await expect(
    page.getByText("Vision · 1 readable documents", { exact: true }),
  ).toBeVisible();
  for (const width of [320, 375, 414, 768]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  }
});

test("OpenAI course questions require an exact local review and explicit send", async ({ page }) => {
  const rawQuestion = "  How does selective repeat work?  ";
  const questionText = rawQuestion.trim();
  const excerpts = [
    { id: "1", text: "Selective repeat buffers out-of-order frames.\n\nOnly  missing frames are retried.", name: "Networks notes.pdf", page: 4 },
    { id: "2", text: "The receiver acknowledges individual frames.", name: "Class notes", page: null },
  ];
  const previewInputs: ExternalCourseInput[] = [];
  const consents: ExternalCourseConsent[] = [];
  let releasePending!: () => void;
  let finishPending!: () => void;
  const pendingRelease = new Promise<void>((resolve) => { releasePending = resolve; });
  const pendingFinished = new Promise<void>((resolve) => { finishPending = resolve; });
  await page.route("**/api/**", async (route) => {
    const url = new URL(route.request().url());
    switch (url.pathname) {
      case "/api/me": return route.fulfill({ json: { email: "external@example.test" } });
      case "/api/data": return route.fulfill({ json: {
        courses: [
          { id: "other", name: "Other module", color: "sage" },
          { id: "networks", name: "Networks", color: "sage" },
        ],
        items: [], actions: [], sources: [], changes: [], preferences: defaultPreferences,
      } });
      case "/api/assistant/status": return route.fulfill({ json: { ready: false } });
      case "/api/assistant/external/status": {
        expect(route.request().method()).toBe("GET");
        return route.fulfill({ json: { enabled: true } });
      }
      case "/api/assistant/external/preview": {
        expect(route.request().method()).toBe("POST");
        const input = route.request().postDataJSON() as ExternalCourseInput;
        expect(input).toEqual({ course_id: "networks", question: rawQuestion, language: "en" });
        previewInputs.push(input);
        const review: ExternalCourseReview = {
          kind: "review", ticket: `ticket-${previewInputs.length}`, question: questionText, excerpts,
          expires_at: new Date(Date.now() + 60_000).toISOString(),
        };
        return route.fulfill({ json: review });
      }
      case "/api/assistant/external/ask": {
        expect(route.request().method()).toBe("POST");
        consents.push(route.request().postDataJSON());
        const canceled = consents.length === 1;
        if (canceled) await pendingRelease;
        try {
          await route.fulfill({ json: {
            answer: canceled ? "Late external response" : "It buffers out-of-order frames [1].",
            supported: true,
            citations: [{ ...excerpts[0], material_id: "lecture", source_url: "", quote: "buffers out-of-order frames" }],
          } });
        } catch (error) {
          if (!canceled) throw error;
        } finally {
          if (canceled) finishPending();
        }
        return;
      }
      case "/api/assistant/ask": throw new Error("External flow unexpectedly requested a local answer");
      case "/api/library": {
        expect(url.searchParams.get("course_id")).toBe("networks");
        return route.fulfill({ json: { documents: [{
          id: "lecture", course_id: "networks", kind: "material", name: excerpts[0].name, source_url: "",
          available: true, revisions: [], created_at: "2026-10-17",
        }] } });
      }
      case "/api/library/materials/lecture/pages": {
        expect(url.searchParams.get("original_page")).toBe("4");
        return route.fulfill({ json: { index: 1, page_count: 1, page: { page: 4, text: excerpts[0].text } } });
      }
      default: return route.fulfill({ json: [] });
    }
  });

  await page.goto("/");
  await page.getByRole("navigation").getByRole("button", { name: "Assistant", exact: true }).click();
  const module = page.getByLabel("Module", { exact: true });
  const question = page.getByLabel("Your question");
  const preview = page.getByRole("button", { name: "Preview for OpenAI" });
  const review = page.getByRole("region", { name: "Review an OpenAI question" });
  const send = review.getByRole("button", { name: "Send question and excerpts to OpenAI" });
  await question.fill(rawQuestion);
  await expect(preview).toHaveCount(0);
  await module.selectOption("networks");
  await question.fill("When's the next lecture?");
  await expect(preview).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Check saved calendar" })).toBeEnabled();
  expect(previewInputs).toHaveLength(0);
  await question.fill(rawQuestion);
  await expect(page.getByRole("button", { name: "Ask local AI" })).toBeDisabled();
  await preview.click();
  await expect(review.getByRole("heading", { name: "Review an OpenAI question" })).toBeFocused();
  await expect(review.getByText(questionText, { exact: true })).toBeVisible();
  await expect(review.getByText(/OpenAI’s API policies apply, and your API account may be charged/)).toBeVisible();
  await expect(review.getByText("[1] Networks notes.pdf · Page 4")).toBeVisible();
  await expect(review.getByText("[2] Class notes · Pasted text")).toBeVisible();
  expect(await review.locator("blockquote p").allTextContents()).toEqual(excerpts.map(({ text }) => text));
  expect(consents).toHaveLength(0);
  await review.getByRole("button", { name: "Dismiss OpenAI review" }).click();
  await expect(preview).toBeFocused();
  await expect(review).toHaveCount(0);
  expect(consents).toHaveLength(0);

  await preview.click();
  await expect(send).toBeEnabled();
  await question.fill("What is cumulative acknowledgment?");
  await expect(review).toHaveCount(0);
  await question.fill(rawQuestion);
  await preview.click();
  await expect(send).toBeEnabled();
  await module.selectOption("other");
  await expect(review).toHaveCount(0);
  await module.selectOption("networks");
  expect(consents).toHaveLength(0);

  const payload = (ticket: string): ExternalCourseConsent => ({
    course_id: "networks", question: questionText, language: "en", ticket, consent: true,
  });
  try {
    await preview.click();
    const started = page.waitForRequest("**/api/assistant/external/ask");
    await send.click();
    const pending = await started;
    const stopped = page.waitForEvent("requestfailed", { predicate: (request) => request === pending });
    await review.getByRole("button", { name: "Stop waiting for OpenAI" }).click();
    await stopped;
    await expect(review).toHaveCount(0);
    await preview.click();
    await send.click();
    const answer = page.getByRole("region", { name: "Course answer" });
    await expect(answer.getByRole("heading", { name: "OpenAI answer" })).toBeFocused();
    await expect(answer).toContainText("It buffers out-of-order frames [1].");
    expect(consents).toEqual([payload("ticket-4"), payload("ticket-5")]);
    releasePending();
    await pendingFinished;
    await expect(page.getByText("Late external response", { exact: true })).toHaveCount(0);
    await answer.getByRole("button", { name: "Read cited page" }).click();
    await expect(page.getByRole("heading", { name: "Text from original page 4" })).toBeVisible();
  } finally {
    releasePending();
  }
});

test("a module without PDFs can check its saved calendar even when the AI is offline, and missing dates stay explicit", async ({
  page,
}) => {
  let missing = false;
  const exerciseText = "  Compare camera projections.\nExplain the difference.  ";
  const requests: ExerciseMatchInput[] = [];
  const guides: ExerciseGuidanceInput[] = [];
  const attemptText = "  A perspective projection changes size with depth.  ";
  const guideAnswers = {
    first_hint: "Start by comparing the camera models.",
    next_hint: "Consider how depth changes the apparent size.",
    worked: "Compare how both models project the same point.",
    feedback: "Your attempt identifies depth. Explain how each model uses it.",
  };
  const exerciseEvidence: ExerciseMatchResult = {
    status: "ambiguous", partial: true, evidence: [
      { document_id: "notes", revision_id: null, name: "Projection notes", page: 17, saved_index: 2,
        quote: "Compare camera projections on this page.", matched_terms: ["camera", "projections"], ocr: true },
      { document_id: "lecture", revision_id: "older", name: "Projection slides.pdf", page: 2, saved_index: null,
        quote: "Compare the two projection methods.", matched_terms: ["projections"] },
    ],
  };
  const pdf = readFileSync("tests/fixtures/blank-page.pdf");
  const older = {
    id: "older", name: "Projection slides.pdf", source_url: "", page_count: 2,
    sha256: createHash("sha256").update(pdf).digest("hex"), byte_length: pdf.length,
    created_at: "2026-10-17", text_indexed: true,
  };
  let releasePending!: () => void;
  let finishPending!: () => void;
  const pendingRelease = new Promise<void>((resolve) => { releasePending = resolve; });
  const pendingFinished = new Promise<void>((resolve) => { finishPending = resolve; });
  await page.route("**/api/**", async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    if (path === "/api/tutor/match") {
      expect(route.request().method()).toBe("POST");
      requests.push(route.request().postDataJSON());
      if (requests.length === 1) return route.fulfill({ status: 503, json: { error: "Unavailable" } });
      if (requests.length === 2) return route.fulfill({ json: { status: "unsupported", partial: false, evidence: [] } });
      if (requests.length === 3) {
        await pendingRelease;
        await route.fulfill({ json: exerciseEvidence }).catch(() => undefined);
        finishPending();
        return;
      }
      return route.fulfill({ json: exerciseEvidence });
    }
    if (path === "/api/tutor/guide") {
      expect(route.request().method()).toBe("POST");
      const request = route.request().postDataJSON() as ExerciseGuidanceInput;
      guides.push(request);
      if (guides.length === 1) return route.fulfill({ json: { supported: false, answer: "", evidence: null } });
      if (request.stage === "worked" && guides.filter(({ stage }) => stage === "worked").length === 1)
        return route.fulfill({ status: 503, json: { error: "Unavailable" } });
      if (request.source.revision_id === "older" && guides.filter(({ source }) => source.revision_id === "older").length === 1)
        return route.fulfill({ status: 409, json: { error: "Stale match" } });
      const result: ExerciseGuidanceResult = {
        supported: true, answer: `${guideAnswers[request.stage]} [1]`,
        evidence: { ...request.source, name: request.source.name + " (verified)" },
      };
      return route.fulfill({ json: result });
    }
    if (path === "/api/library") {
      expect(url.searchParams.get("course_id")).toBe("c");
      return route.fulfill({ json: { documents: [
        { id: "notes", name: "Projection notes", course_id: "c", kind: "material", source_url: "",
          available: true, created_at: "2026-10-16", revisions: [] },
        { id: "lecture", name: "Projection slides", course_id: "c", kind: "pdf", source_url: "",
          available: true, created_at: "2026-10-17", revisions: [{ ...older, id: "newer", created_at: "2026-10-18" }, older] },
      ] } });
    }
    if (path === "/api/library/materials/notes/pages") {
      expect(url.search).toBe("?index=2");
      return route.fulfill({ json: {
        index: 2, page_count: 2, page: { page: 17, text: "This is the second saved excerpt on page 17." },
      } });
    }
    if (path === "/api/library/revisions/older/parts/0")
      return route.fulfill({ contentType: "application/octet-stream", body: pdf });
    if (path === "/api/library/revisions/older/annotations") {
      expect(url.searchParams.get("page")).toBe("2");
      return route.fulfill({ json: { annotations: [] } });
    }
    const json =
      path === "/api/me"
        ? { email: "calendar@test.invalid" }
        : path === "/api/data"
          ? {
              courses: [
                { id: "c", name: "Computer Vision", code: "CV", color: "sage" },
                { id: "other", name: "Other module", color: "sage" },
              ],
              items: [],
              actions: [],
              sources: [],
              changes: [],
              preferences: defaultPreferences,
            }
          : path === "/api/assistant/status"
            ? { ready: false }
            : path === "/api/assistant/ask"
              ? {
                  answer: "",
                  supported: !missing,
                  citations: [],
                  calendar: {
                    kind: "lecture",
                    item: missing
                      ? null
                      : {
                          id: "i",
                          title: "Vision lecture",
                          starts_at: "2026-10-21T08:30:00.000Z",
                          ends_at: null,
                          all_day: false,
                          verification: "confirmed",
                          source_url: "",
                        },
                    last_checked: null,
                    source_current: false,
                  },
                }
              : [];
    return route.fulfill({ json });
  });
  await page.goto("/");
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Assistant", exact: true })
    .click();
  await page.getByLabel("Module", { exact: true }).selectOption("c");
  await page.getByLabel("Your question").fill("When's the next lecture?");
  const check = page.getByRole("button", {
    name: "Check saved calendar",
    exact: true,
  });
  await expect(check).toBeEnabled();
  await check.click();
  await expect(
    page.getByRole("region", { name: "Course answer" }),
  ).toContainText("Vision lecture");
  await expect(
    page.getByRole("region", { name: "Course answer" }),
  ).toContainText("10:30");
  await expect(
    page.getByRole("region", { name: "Course answer" }),
  ).toContainText("Verify this date");
  missing = true;
  await check.click();
  await expect(
    page.getByRole("region", { name: "Course answer" }),
  ).toContainText("No upcoming entry");
  await expect(
    page.getByRole("region", { name: "Course answer" }),
  ).not.toContainText("Vision lecture");

  const chooseModule = page.getByLabel("Module", { exact: true });
  const openPractice = page.getByText("Practice an exercise", { exact: true });
  const exercise = page.getByLabel("Exercise text");
  const match = page.getByRole("button", { name: "Find matching course material" });
  await openPractice.click();
  await exercise.fill(exerciseText);
  expect(requests).toHaveLength(0);
  await match.click();
  await expect(page.getByRole("alert")).toHaveText("Course material could not be matched. Try again.");
  await page.getByRole("button", { name: "Retry matching" }).click();
  await expect(page.getByText("No saved course excerpts match this exercise.")).toBeVisible();
  await expect(exercise).toHaveValue(exerciseText);

  try {
    const started = page.waitForRequest("**/api/tutor/match");
    await match.click();
    const pending = await started;
    await expect.poll(() => requests.length).toBe(3);
    const aborted = page.waitForEvent("requestfailed", { predicate: (request) => request === pending });
    await chooseModule.selectOption("other");
    await aborted;
    await expect(exercise).toHaveValue("");
    releasePending();
    await pendingFinished;
    await expect(page.getByText("Several sources match.", { exact: false })).toHaveCount(0);
    await chooseModule.selectOption("c");
    await exercise.fill(exerciseText);
    await match.click();
    await expect(page.getByText("Several sources match.", { exact: false })).toBeVisible();
    await expect(page.getByText("The match covers only part of this module’s saved material.")).toBeVisible();
    await expect(page.getByText("OCR-derived text · check the original page", { exact: false })).toBeVisible();
    expect(requests).toEqual(Array.from({ length: 4 }, () => ({ course_id: "c", exercise: exerciseText })));
    const legacy = page.getByRole("listitem").filter({ hasText: "Projection notes · Page 17" });
    const guidance = page.getByRole("region", { name: "Local exercise guidance" });
    const first = guidance.getByRole("button", { name: "Get first hint" });
    const next = guidance.getByRole("button", { name: "Get next hint" });
    const feedback = guidance.getByRole("button", { name: "Get feedback" });
    await expect(guidance).toHaveCount(0);
    expect(guides).toHaveLength(0);
    await legacy.getByRole("radio", { name: "Use this excerpt for guidance" }).check();
    await expect(next).toBeDisabled();
    await expect(feedback).toBeDisabled();
    expect(guides).toHaveLength(0);
    await first.click();
    await expect(guidance.getByText("The selected excerpt does not support this guidance.")).toBeVisible();
    await expect(next).toBeDisabled();
    await first.click();
    await expect(guidance.getByText(guideAnswers.first_hint)).toBeVisible();
    await next.click();
    await expect(guidance.getByText(guideAnswers.next_hint)).toBeVisible();
    await expect(guidance.getByText(guideAnswers.first_hint)).toBeVisible();
    await guidance.getByRole("button", { name: "Show worked explanation" }).click();
    await expect(guidance.getByRole("alert")).toContainText("Local AI is not ready.");
    await guidance.getByRole("button", { name: "Retry guidance" }).click();
    await expect(guidance.getByText(guideAnswers.worked)).toBeVisible();
    await guidance.getByLabel("Your attempt").fill(attemptText);
    expect(guides).toHaveLength(5);
    await feedback.click();
    await expect(guidance.getByText(guideAnswers.feedback)).toBeVisible();
    expect(guides).toEqual((["first_hint", "first_hint", "next_hint", "worked", "worked", "feedback"] as const)
      .map((stage) => ({
        course_id: "c", exercise: exerciseText, language: "en", stage, source: exerciseEvidence.evidence[0],
        ...(stage === "feedback" && { attempt: attemptText }),
      })));
    await expect(guidance.getByText("Projection notes (verified) · Page 17")).toBeVisible();
    await expect(guidance.getByText("OCR-derived text · check the original page", { exact: false })).toBeVisible();
    await guidance.getByRole("button", { name: "Read guidance source" }).click();
    await expect(page.getByRole("heading", { name: "Text from original page 17" })).toBeVisible();
    await expect(page.getByText("This is the second saved excerpt on page 17.")).toBeVisible();
    await page.getByRole("navigation").getByRole("button", { name: "Assistant", exact: true }).click();
    await chooseModule.selectOption("c");
    await openPractice.click();
    await exercise.fill(exerciseText);
    await match.click();
    const uploaded = page.getByRole("listitem").filter({ hasText: "Projection slides.pdf · Page 2" });
    const pickUploaded = uploaded.getByRole("radio", { name: "Use this excerpt for guidance" });
    await pickUploaded.check();
    await first.click();
    await expect(guidance.getByRole("alert")).toContainText("This exercise source changed.");
    await expect(guidance.getByRole("button", { name: "Read guidance source" })).toHaveCount(0);
    await guidance.getByRole("button", { name: "Refresh exercise matches" }).click();
    await expect(pickUploaded).not.toBeChecked();
    expect(guides).toHaveLength(7);
    await pickUploaded.check();
    await first.click();
    await expect(guidance.getByText("Projection slides.pdf (verified) · Page 2")).toBeVisible();
    expect(guides.at(-1)).toEqual({
      course_id: "c", exercise: exerciseText, language: "en", stage: "first_hint", source: exerciseEvidence.evidence[1],
    });
    await guidance.getByRole("button", { name: "Read guidance source" }).click();
    await expect(page.getByLabel("PDF revision")).toHaveValue("older");
    await expect(page.getByRole("figure", { name: "Original page 2" })).toBeVisible();
  } finally {
    releasePending();
  }
});

test("keyboard users can skip navigation, identify dialogs and dismiss mobile navigation", async ({
  page,
}) => {
  await page.goto("/");
  await page.keyboard.press("Tab");
  await expect(
    page.getByRole("link", { name: "Skip to content" }),
  ).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("main")).toBeFocused();
  await page
    .locator(".demo-strip")
    .getByRole("button", { name: "Sign in", exact: true })
    .click();
  await expect(
    page.getByRole("dialog", { name: "Your academic space" }),
  ).toBeVisible();
  for (const theme of ["light", "dark"]) {
    const contrast = await page
      .getByLabel("Email", { exact: true })
      .evaluate((input, theme) => {
        document.documentElement.dataset.theme = theme;
        const style = getComputedStyle(input);
        const lum = (color: string) => {
          const rgb = color
            .match(/[\d.]+/g)!
            .slice(0, 3)
            .map(Number)
            .map((v) => {
              const s = v / 255;
              return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
            });
          return rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722;
        };
        const a = lum(style.borderTopColor),
          b = lum(style.backgroundColor);
        return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      }, theme);
    expect(contrast).toBeGreaterThanOrEqual(3);
  }
  await page.evaluate(() => {
    document.documentElement.dataset.theme = "light";
  });
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).not.toBeVisible();
  await page.setViewportSize({ width: 375, height: 900 });
  const toggle = page.getByRole("button", {
    name: "Open navigation",
    exact: true,
  });
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await page
    .getByRole("button", { name: "Close navigation", exact: true })
    .focus();
  await page.keyboard.press("Escape");
  await expect(toggle).toBeFocused();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
});

test("Today surfaces evidenced dates, flags old dates and retries failed refreshes without writing tasks", async ({
  page,
}) => {
  let failed = false,
    writes = 0;
  const future = {
    course_id: "c",
    document_key: "a".repeat(64),
    document_hash: "b".repeat(64),
    document_name: "Sheet.pdf",
    document: "Sheet.pdf",
    deadline: "2099-10-22T00:00:00.000Z",
    all_day: true,
    evidence: "Abgabe 22.10.2099",
    page: 2,
    source_url: "",
    title: "Date",
  };
  await page.route("**/api/**", (r) => {
    const path = new URL(r.request().url()).pathname;
    if (r.request().method() !== "GET") writes++;
    if (path === "/api/materials/candidates" && failed)
      return r.fulfill({ status: 503, json: { error: "Unavailable" } });
    const json =
      path === "/api/me"
        ? { email: "dates@test.invalid" }
        : path === "/api/data"
          ? {
              courses: [
                { id: "c", name: "Networks", code: "NET", color: "sage" },
              ],
              items: [],
              actions: [],
              changes: [],
              sources: [],
              preferences: defaultPreferences,
            }
          : path === "/api/materials/candidates"
            ? [
                {
                  ...future,
                  document_key: "c".repeat(64),
                  deadline: "2020-01-01T00:00:00.000Z",
                  evidence: "Abgabe 01.01.2020",
                },
                future,
              ]
            : [];
    return r.fulfill({ json });
  });
  await page.goto("/");
  await page.getByText("Dates to review (2)", { exact: true }).click();
  const region = page.getByRole("region", { name: "Dates to review" });
  await expect(region.locator("article").first()).toContainText(
    future.evidence,
  );
  await expect(region).toContainText("Networks · Sheet.pdf");
  await expect(region).toContainText("Date only · no exact time is recorded.");
  await expect(region).toContainText(
    "Past date · check the semester before saving.",
  );
  expect(writes).toBe(0);
  for (const width of [320, 375, 414, 768]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  }
  failed = true;
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(page.getByRole("alert")).toContainText(
    "Could not refresh suggested dates",
  );
  failed = false;
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(
    page.getByText("Dates to review (2)", { exact: true }),
  ).toBeVisible();
  expect(writes).toBe(0);
});

test("Personal AI tutor stays idle until opened and handles unexpected empty responses without crashing Assistant", async ({
  page,
}) => {
  let tutorRequests = 0;
  await page.route("**/api/**", (r) => {
    const path = new URL(r.request().url()).pathname;
    if (path === "/api/tutor/conversations") {
      tutorRequests++;
      return r.fulfill({ json: [] });
    }
    const json =
      path === "/api/me"
        ? { email: "tutor-guard@test.invalid" }
        : path === "/api/data"
          ? {
              courses: [{ id: "c", name: "Databases", code: "DB", color: "sage" }],
              items: [],
              sources: [],
              changes: [],
              preferences: defaultPreferences,
            }
          : path === "/api/assistant/status"
            ? { ready: false }
            : [];
    return r.fulfill({ json });
  });

  await page.goto("/");
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Assistant", exact: true })
    .click();
  await page.getByLabel("Module", { exact: true }).selectOption("c");
  await expect(page.getByLabel("Your question")).toBeVisible();
  expect(tutorRequests).toBe(0);

  await page.getByText("Personal AI tutor", { exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Start tutor session", exact: true }),
  ).toBeVisible();
  await expect.poll(() => tutorRequests).toBe(1);
  await page.waitForTimeout(200);
  expect(tutorRequests).toBe(1);
});
