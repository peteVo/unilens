import { randomUUID } from "node:crypto";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

let sharedCookies: Awaited<ReturnType<BrowserContext["cookies"]>> | null = null;

async function registerCourse(page: Page, baseURL: string, courseName: string) {
  const headers = { Origin: new URL(baseURL).origin };
  if (!sharedCookies) {
    const reg = await page.request.post("/api/auth/register", {
      headers,
      data: {
        email: `phase2-${Date.now()}-${Math.random().toString(16).slice(2)}@example.test`,
        password: "a-local-test-password-123",
      },
    });
    expect(reg.ok()).toBe(true);
    sharedCookies = await page.context().cookies();
  } else {
    await page.context().addCookies(sharedCookies);
  }
  const created = await page.request.post("/api/courses", {
    headers,
    data: { name: courseName },
  });
  expect(created.ok()).toBe(true);
  const { id } = (await created.json()) as { id: string };
  return { headers, courseId: id };
}

test("Study Studio generates reviewable cited drafts, requires explicit save, and round-trips Anki TSV across reload", async ({
  page,
  baseURL,
}) => {
  const quote = "An eigenvalue satisfies Av = lambda v.";
  const { headers, courseId } = await registerCourse(page, baseURL!, "Linear Algebra");
  const savedMat = await page.request.post("/api/materials", {
    headers,
    data: {
      course_id: courseId,
      name: "Eigenvalues.txt",
      source_url: "",
      pages: [{ page: null, text: quote }],
    },
  });
  expect(savedMat.ok()).toBe(true);
  const { id: materialId } = (await savedMat.json()) as { id: string };

  let failGenerate = true;
  await page.route("**/api/study/generate", async (route) => {
    if (failGenerate) {
      await route.fulfill({ status: 503, json: { error: "Local AI is not ready." } });
      return;
    }
    await route.fulfill({
      json: {
        drafts: [
          {
            source: {
              document_id: materialId,
              revision_id: null,
              name: "Eigenvalues.txt",
              page: null,
              saved_index: 1,
              quote,
            },
            content: {
              kind: "flashcard",
              topic: "Eigenvalues",
              prompt: "What equation defines an eigenvalue?",
              answer: "Av = lambda v",
            },
          },
          {
            source: {
              document_id: materialId,
              revision_id: null,
              name: "Eigenvalues.txt",
              page: null,
              saved_index: 1,
              quote,
            },
            content: {
              kind: "summary",
              topic: "Eigenvalues",
              title: "Eigenvalue definition",
              summary: "Vectors scaled by a linear transformation.",
            },
          },
        ],
        skipped_duplicates: 0,
        dropped_ungrounded: 0,
        sources_used: 1,
      },
    });
  });

  await page.goto("/");
  await page.getByRole("navigation").getByRole("button", { name: "Study", exact: true }).click();
  await page.getByLabel("Study module").selectOption(courseId);
  const studio = page.getByRole("region", { name: "Study Studio" });
  await expect(studio.getByText("Eigenvalues.txt")).toBeVisible();

  await studio.getByRole("button", { name: "Generate study drafts", exact: true }).click();
  await expect(studio.getByRole("alert")).toContainText("Configure a local AI model in Settings before generating study drafts.");

  failGenerate = false;
  await studio.getByRole("button", { name: "Generate study drafts", exact: true }).click();
  await expect(studio.getByText("Drafts ready (2). Duplicates skipped (0). Ungrounded dropped (0).")).toBeVisible();
  await expect(studio.getByRole("button", { name: "Export Anki TSV", exact: true })).toBeDisabled();

  await studio.getByRole("button", { name: "Save study card", exact: true }).click();
  await expect(studio.getByRole("button", { name: "Export Anki TSV", exact: true })).toBeEnabled();

  await page.reload();
  await page.getByRole("navigation").getByRole("button", { name: "Study", exact: true }).click();
  await page.getByLabel("Study module").selectOption(courseId);
  await expect(page.getByRole("heading", { name: "What equation defines an eigenvalue?" })).toBeVisible();

  const exportWait = page.waitForResponse((res) => res.url().includes("/api/study/anki/export"));
  await page.getByRole("button", { name: "Export Anki TSV", exact: true }).click();
  const exportRes = await exportWait;
  expect(exportRes.status()).toBe(200);
  expect(await exportRes.text()).toContain("What equation defines an eigenvalue?");

  await page.getByLabel("Import Anki TSV").setInputFiles({
    name: "notes.tsv",
    mimeType: "text/tab-separated-values",
    buffer: Buffer.from("Determinant\tProduct of eigenvalues\tLinear Algebra\n"),
  });
  await expect(page.getByText("Anki preview: 1 new cards, 0 duplicates skipped, 0 over limit.")).toBeVisible();
  await page.getByRole("button", { name: "Confirm Anki import", exact: true }).click();
  await expect(page.getByText("Imported 1 Anki cards. Duplicates skipped (0).")).toBeVisible();

  await page.reload();
  await page.getByRole("navigation").getByRole("button", { name: "Study", exact: true }).click();
  await page.getByLabel("Study module").selectOption(courseId);
  await expect(page.getByRole("heading", { name: "Determinant" })).toBeVisible();
});

test("Whole-document translation persists glossary terms, preserves 503 error alerts and tracks batch progress", async ({
  page,
  baseURL,
}) => {
  const { courseId } = await registerCourse(page, baseURL!, "Translation Studio");
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/");
  await page.getByRole("navigation").getByRole("button", { name: "Library", exact: true }).click();
  await page.getByRole("combobox", { name: "Module", exact: true }).selectOption(courseId);
  await page.getByText("Import PDF", { exact: true }).click();
  await page.getByLabel("PDF file · up to 10 MB and 200 pages").setInputFiles("tests/fixtures/translation-export.pdf");
  await page.getByRole("button", { name: "Save PDF", exact: true }).click();
  await expect(page.getByRole("figure", { name: "Original page 1" })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("PDF text indexing finished.", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Show page translation", exact: true }).click();
  await page.getByText("Whole document & glossary", { exact: true }).click();

  await page.getByLabel("Source term", { exact: true }).fill("Eigenvalue");
  await page.getByLabel("Target term", { exact: true }).fill("Eigenwert");
  await page.getByRole("button", { name: "Save term", exact: true }).click();
  await expect(page.locator(".library-glossary-list")).toContainText("Eigenvalue → Eigenwert");

  await page.reload();
  await page.getByRole("navigation").getByRole("button", { name: "Library", exact: true }).click();
  await page.getByRole("combobox", { name: "Module", exact: true }).selectOption(courseId);
  await page.getByRole("button", { name: /translation-export\.pdf/ }).click();
  await expect(page.getByRole("figure", { name: "Original page 1" })).toBeVisible({ timeout: 20_000 });
  await page.getByRole("button", { name: "Show page translation", exact: true }).click();
  await page.getByText("Whole document & glossary", { exact: true }).click();
  await expect(page.locator(".library-glossary-list")).toContainText("Eigenvalue → Eigenwert");

  await page.locator(".library-glossary-list").getByRole("button", { name: "Remove", exact: true }).click();
  await expect(page.getByText("No glossary terms saved for this module and language pair.", { exact: true })).toBeVisible();

  let failBatch = true;
  await page.route("**/api/library/revisions/*/translations/batch", async (route) => {
    if (failBatch) {
      await route.fulfill({ status: 503, json: { error: "Local AI is not ready." } });
      return;
    }
    await route.fulfill({
      json: {
        completed: 1,
        skipped_ready: 0,
        skipped_unavailable: 0,
        failed: 0,
        remaining: 0,
        memory_hits: 1,
        cancelled: false,
      },
    });
  });

  await page.getByRole("button", { name: "Translate remaining pages", exact: true }).click();
  await expect(page.locator(".library-document-translation").getByRole("alert")).toContainText(
    "Local AI is not ready. Start Ollama with cloud features disabled and install the configured model.",
  );

  failBatch = false;
  await page.getByRole("button", { name: "Translate remaining pages", exact: true }).click();
  await expect(page.getByText("Translated 1 pages (0 failed, 1 reused from translation memory).")).toBeVisible();
});

test("Personal AI tutor persists sessions, shows grounded citations, exports Markdown and deletes cleanly", async ({
  page,
  baseURL,
}) => {
  const quote = "Paging divides virtual memory into fixed-size pages.";
  const { headers, courseId } = await registerCourse(page, baseURL!, "Operating Systems");
  const savedMat = await page.request.post("/api/materials", {
    headers,
    data: {
      course_id: courseId,
      name: "Memory.txt",
      source_url: "",
      pages: [{ page: null, text: quote }],
    },
  });
  expect(savedMat.ok()).toBe(true);
  const { id: materialId } = (await savedMat.json()) as { id: string };

  let failTurn = true;
  await page.route("**/api/tutor/conversations/*/turns", async (route) => {
    if (failTurn) {
      await route.fulfill({ status: 503, json: { error: "Local AI is unavailable" } });
      return;
    }
    const now = new Date().toISOString();
    const convId = route.request().url().split("/").at(-2)!;
    await route.fulfill({
      json: {
        student: {
          id: randomUUID(),
          conversation_id: convId,
          role: "student",
          mode: "hint",
          content: "How does paging work?",
          citations: [],
          supported: true,
          has_image: false,
          provider: "local",
          created_at: now,
        },
        tutor: {
          id: randomUUID(),
          conversation_id: convId,
          role: "tutor",
          mode: "hint",
          content: "Start by checking how virtual addresses map to fixed-size frames.",
          citations: [
            {
              document_id: materialId,
              revision_id: null,
              name: "Memory.txt",
              page: 1,
              saved_index: 1,
              quote,
            },
          ],
          supported: true,
          has_image: false,
          provider: "local",
          created_at: now,
        },
        updated_at: now,
      },
    });
  });

  await page.goto("/");
  await page.getByRole("navigation").getByRole("button", { name: "Assistant", exact: true }).click();
  await page.getByLabel("Module", { exact: true }).selectOption(courseId);
  await page.getByText("Personal AI tutor", { exact: true }).click();

  await page.getByLabel("New tutor session title (optional)").fill("Paging hints");
  await page.getByRole("button", { name: "Start tutor session", exact: true }).click();
  await expect(page.getByLabel("Tutor session")).toBeVisible();

  await page.getByLabel("Question or topic").fill("How does paging work?");
  await page.getByRole("button", { name: "Send to tutor", exact: true }).click();
  await expect(page.locator(".tutor-conversations").getByRole("alert")).toBeVisible();

  failTurn = false;
  await page.getByRole("button", { name: "Send to tutor", exact: true }).click();
  await expect(page.locator(".tutor-history")).toContainText("fixed-size frames");
  await expect(page.locator(".tutor-citations")).toContainText(quote);

  await page.reload();
  await page.getByRole("navigation").getByRole("button", { name: "Assistant", exact: true }).click();
  await page.getByLabel("Module", { exact: true }).selectOption(courseId);
  await page.getByText("Personal AI tutor", { exact: true }).click();
  await expect(page.getByRole("combobox", { name: "Tutor session", exact: true })).toContainText("Paging hints");

  const exportWait = page.waitForResponse((res) => res.url().includes("/export?format=markdown"));
  await page.getByRole("button", { name: "Export Markdown", exact: true }).click();
  expect((await exportWait).status()).toBe(200);

  await page.getByRole("button", { name: "Delete session", exact: true }).click();
  await expect(page.getByText("Tutor conversation deleted.", { exact: true })).toBeVisible();
});

test("Intelligent exam prep extracts local candidates, saves cited mock drafts, checks written rubrics and assesses readiness", async ({
  page,
  baseURL,
}) => {
  const { courseId } = await registerCourse(page, baseURL!, "Algorithms");
  await page.goto("/");
  await page.getByRole("navigation").getByRole("button", { name: "Library", exact: true }).click();
  await page.getByRole("combobox", { name: "Module", exact: true }).selectOption(courseId);
  await page.getByText("Import PDF", { exact: true }).click();
  await page.getByLabel("PDF file · up to 10 MB and 200 pages").setInputFiles("tests/fixtures/exercise.pdf");
  await page.getByRole("button", { name: "Save PDF", exact: true }).click();
  await expect(page.getByRole("figure", { name: "Original page 1" })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("PDF text indexing finished.", { exact: true })).toBeVisible();

  const searchRes = await page.request.get(`/api/library/search?course_id=${encodeURIComponent(courseId)}&query=Abgabe`);
  const { hits } = (await searchRes.json()) as {
    hits: Array<{ document_id: string; revision_id: string; page: number; saved_index: number; snippet: string }>;
  };
  const hit = hits[0];
  const exactQuote = "Abgabe";

  await page.route("**/api/study/exams/generate-mock", (route) =>
    route.fulfill({
      json: {
        drafts: [
          {
            kind: "mcq",
            topic: "Exercise 1",
            prompt: "Which topic appears in the indexed exam PDF?",
            choices: ["Exercise 1", "Unrelated topic"],
            correct_choice: 0,
            points: 4,
            source: {
              document_id: hit.document_id,
              revision_id: hit.revision_id,
              name: "exercise.pdf",
              page: hit.page,
              saved_index: null,
              quote: exactQuote,
            },
          },
          {
            kind: "written",
            topic: "Proofs",
            prompt: "Outline the main requirement from the exam.",
            points: 6,
            rubric: ["States the core requirement clearly"],
            source: {
              document_id: hit.document_id,
              revision_id: hit.revision_id,
              name: "exercise.pdf",
              page: hit.page,
              saved_index: null,
              quote: exactQuote,
            },
          },
        ],
        dropped_unverified: 0,
        disclaimer: "For study practice only.",
      },
    }),
  );
  await page.route("**/api/study/mock/written-feedback", (route) =>
    route.fulfill({
      json: {
        supported: true,
        summary: "Your answer addresses the core requirement.",
        criteria: [{ criterion: "States the core requirement clearly", status: "met", note: "Supported by your answer." }],
        citations: [],
        disclaimer: "For study practice only.",
      },
    }),
  );

  await page.getByRole("navigation").getByRole("button", { name: "Exams", exact: true }).click();
  await page.getByLabel("Exam module").selectOption(courseId);
  await expect(page.getByText("No past exams indexed for this module.")).toBeVisible();
  await expect(page.getByLabel("Exam title")).toBeVisible();
  await page.getByLabel("Exam title").fill("Algorithms sitting 2026");
  await page.getByLabel("Provenance note").fill("Synthetic archive");
  await page.getByRole("button", { name: "Index past exam", exact: true }).click();
  await expect(page.getByText("Past exam added to the index.", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Extract candidates locally", exact: true }).click();
  await expect(page.getByText(/Found \d+ candidate questions across \d+ topics\./)).toBeVisible();

  await page.getByRole("button", { name: "Generate cited mock drafts", exact: true }).click();
  await expect(page.getByText("Verified 2 cited drafts (0 unverified dropped).")).toBeVisible();

  await page.getByRole("button", { name: "Save as quiz card", exact: true }).click();
  await expect(page.getByRole("button", { name: "Saved to Study", exact: true })).toBeVisible();

  await page.getByLabel("Your written answer").fill("The main requirement is stated on page 1.");
  await page.getByRole("button", { name: "Check against rubric", exact: true }).click();
  await expect(page.locator(".written-feedback-box")).toContainText("Met · States the core requirement clearly");

  const futureDate = new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10);
  await page.getByLabel("Readiness target date").fill(futureDate);
  const readinessWait = page.waitForResponse((res) => res.url().includes("/api/study/exams/readiness"));
  await page.getByRole("button", { name: "Assess readiness", exact: true }).click();
  expect((await readinessWait).status()).toBe(200);
  await expect(page.locator(".readiness-topic-list")).toContainText("Exercise 1");

  await page.reload();
  await page.getByRole("navigation").getByRole("button", { name: "Exams", exact: true }).click();
  await page.getByLabel("Exam module").selectOption(courseId);
  await expect(page.getByRole("heading", { name: "Algorithms sitting 2026" })).toBeVisible();
  await expect(page.locator(".mock-card-list")).toContainText("Which topic appears in the indexed exam PDF?");
});

test("Concept graph suggestions support reject, edit and accept into persisted relations without narrow-screen overflow", async ({
  page,
  baseURL,
}) => {
  const quote = "Graphs support BFS and DFS traversals.";
  const { headers, courseId } = await registerCourse(page, baseURL!, "Graph Theory");
  const savedMat = await page.request.post("/api/materials", {
    headers,
    data: {
      course_id: courseId,
      name: "Graphs.txt",
      source_url: "",
      pages: [{ page: null, text: quote }],
    },
  });
  expect(savedMat.ok()).toBe(true);
  const { id: materialId } = (await savedMat.json()) as { id: string };
  const source = {
    document_id: materialId,
    revision_id: null,
    name: "Graphs.txt",
    page: null,
    saved_index: 1,
    quote,
  };
  const savedCard = await page.request.post("/api/study/cards", {
    headers,
    data: {
      course_id: courseId,
      source,
      content: { kind: "flashcard", topic: "Graphs", prompt: "What traverses graphs?", answer: "BFS and DFS" },
    },
  });
  expect(savedCard.ok()).toBe(true);
  const { id: cardId } = (await savedCard.json()) as { id: string };

  await page.route("**/api/graph/suggestions", (route) =>
    route.fulfill({
      json: {
        suggestions: [
          {
            course_id: courseId,
            target_course_id: courseId,
            from_topic: "Graphs",
            to_topic: "BFS",
            kind: "prerequisite",
            confidence: "medium",
            source_card_id: cardId,
            source,
            reason: "BFS operates on graph representations.",
          },
          {
            course_id: courseId,
            target_course_id: courseId,
            from_topic: "Graphs",
            to_topic: "DFS",
            kind: "related",
            confidence: "low",
            source_card_id: cardId,
            source,
            reason: "DFS is a related traversal.",
          },
        ],
        skipped_existing: 0,
        dropped_unverified: 0,
      },
    }),
  );

  await page.goto("/");
  await page.getByRole("navigation").getByRole("button", { name: "Concepts", exact: true }).click();
  await page.getByLabel("Concept module").selectOption(courseId);
  await page.getByRole("button", { name: "Suggest links locally", exact: true }).click();
  const list = page.locator(".graph-suggestion-list > li");
  await expect(list).toHaveCount(2);

  await list.nth(1).getByRole("button", { name: "Reject", exact: true }).click();
  await expect(list).toHaveCount(1);

  await list.first().getByLabel("Confidence").selectOption("high");
  await list.first().getByRole("button", { name: "Accept relation", exact: true }).click();
  await expect(list).toHaveCount(0);

  await page.reload();
  await page.getByRole("navigation").getByRole("button", { name: "Concepts", exact: true }).click();
  await page.getByLabel("Concept module").selectOption(courseId);
  await expect(page.getByRole("table")).toContainText("Graphs");
  await expect(page.getByRole("table")).toContainText("BFS");

  await page.setViewportSize({ width: 375, height: 900 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
