import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { expect, test } from "@playwright/test";
import type { LibraryDocument } from "../../packages/core/library";

test("the module library preserves PDF revisions and reads original pages and legacy excerpts", async ({
  page,
  baseURL,
}) => {
  const headers = { Origin: new URL(baseURL!).origin };
  const registered = await page.request.post("/api/auth/register", {
    headers,
    data: {
      email: `library-${Date.now()}@example.test`,
      password: "a-local-test-password-123",
    },
  });
  expect(registered.ok()).toBe(true);
  const created = await page.request.post("/api/courses", {
    headers,
    data: { name: "Library Module" },
  });
  expect(created.ok()).toBe(true);
  const { id: courseId } = await created.json();
  const material = await page.request.post("/api/materials", {
    headers,
    data: {
      course_id: courseId,
      name: "Prüfung notes",
      pages: [
        { page: 4, text: "Earlier contents" },
        { page: 17, text: "Đồ thị and graph" },
      ],
    },
  });
  expect(material.ok()).toBe(true);
  const { id: materialId } = await material.json();

  await page.goto("/");
  await page.getByRole("navigation").getByRole("button", { name: "Library" }).click();
  const titles = page.getByRole("searchbox", { name: "Search document titles" });
  await titles.fill("prufung");
  await page.getByRole("button", { name: /Prüfung notes/ }).click();
  await expect(page.getByRole("heading", { name: "Text from original page 4" })).toBeVisible();
  await page.getByRole("button", { name: "Next page", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Text from original page 17" })).toBeVisible();
  await expect(page.getByText("Đồ thị and graph", { exact: true })).toBeVisible();
  await titles.clear();

  await page.getByText("Import PDF", { exact: true }).click();
  const fileInput = page.getByLabel("PDF file · up to 10 MB and 200 pages");
  async function savePdf(path: string) {
    await fileInput.setInputFiles(path);
    await page.getByRole("button", { name: "Save PDF", exact: true }).click();
    await expect(page.getByText("PDF saved in this module.", { exact: true })).toBeVisible({
      timeout: 20_000,
    });
  }
  const original = "tests/fixtures/blank-page.pdf";
  await savePdf(original);
  await expect(page.getByText("PDF text indexing finished.", { exact: true })).toBeVisible();
  await expect(page.getByRole("figure", { name: "Original page 1" })).toBeVisible();
  await page.getByText("Page text", { exact: true }).click();
  const paragraph = page.getByText(/Abgabe bis zum 20.10.2026/);
  await expect(paragraph).toBeVisible();
  await paragraph.evaluate((text) => {
    const range = document.createRange();
    range.selectNodeContents(text);
    window.getSelection()!.removeAllRanges();
    window.getSelection()!.addRange(range);
  });
  await page.getByRole("button", { name: "Use selected text in a note" }).click();
  const annotations = page.getByRole("region", { name: "Page annotations" });
  await expect(annotations.locator("blockquote")).toContainText("Abgabe bis zum");
  await annotations.getByText("Set region coordinates").click();
  for (const [label, value] of [
    ["Left (%)", "10"], ["Top (%)", "20"], ["Width (%)", "30"], ["Height (%)", "40"],
  ]) await annotations.getByLabel(label).fill(value);
  await annotations.getByRole("button", { name: "Use this region" }).click();
  await annotations.getByLabel("Note on this page").fill("Revisit this method");
  await annotations.getByRole("button", { name: "Save annotation" }).click();
  await expect(annotations.getByText("Revisit this method", { exact: true })).toBeVisible();
  const next = page.getByRole("button", { name: "Next page", exact: true });
  await next.focus();
  await next.press("Enter");
  await expect(page.getByRole("figure", { name: "Original page 2" })).toBeVisible();
  await expect(annotations.getByText("Revisit this method", { exact: true })).toHaveCount(0);
  await annotations.getByRole("button", { name: "Select a region on the page" }).click();
  const picker = page.locator(".pdf-annotation-picker");
  await picker.scrollIntoViewIfNeeded();
  const bounds = (await picker.boundingBox())!;
  await page.mouse.move(bounds.x + bounds.width * 0.2, bounds.y + bounds.height * 0.3);
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width * 0.45, bounds.y + bounds.height * 0.5);
  await page.mouse.up();
  await expect(page.locator(".pdf-annotation-highlight")).toBeVisible();
  await expect(annotations.getByText("Page region selected.", { exact: true })).toBeVisible();
  await annotations.getByRole("button", { name: "Clear selection" }).click();

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download original PDF" }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("blank-page.pdf");
  expect(new Uint8Array(readFileSync(await download.path()))).toEqual(
    new Uint8Array(readFileSync(original)),
  );

  await page.getByLabel("Save PDF as").selectOption({ label: "Revision of blank-page.pdf" });
  await page.getByLabel("Original source link (optional)").fill("https://example.test/revision");
  await page.route("**/api/library/uploads", (route) =>
    route.continue({
      postData: JSON.stringify({ ...route.request().postDataJSON(), page_count: 5 }),
    }),
    { times: 1 },
  );
  await savePdf("tests/fixtures/exercise.pdf");
  await expect(page.getByText("PDF text indexing finished.", { exact: true })).toBeVisible();
  await expect(page.getByText("Page 1 of 1", { exact: true })).toBeVisible();
  await expect(annotations.getByText("Revisit this method", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Open original source" })).toHaveAttribute(
    "href",
    "https://example.test/revision",
  );
  const revision = page.getByLabel("PDF revision");
  await expect(revision.locator("option")).toHaveCount(2);
  await revision.selectOption({ index: 1 });
  await expect(page.getByText("Page 1 of 2", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Open original source" })).toHaveCount(0);
  await expect(annotations.getByText("Revisit this method", { exact: true })).toBeVisible();
  await annotations.getByRole("button", { name: "Show annotated region" }).click();
  await expect(page.locator(".pdf-annotation-highlight")).toBeVisible();
  await annotations.getByRole("button", { name: "Edit annotation" }).click();
  await annotations.getByLabel("Edit note").fill("Review this method again");
  await annotations.getByRole("button", { name: "Save annotation" }).click();
  await expect(annotations.getByText("Review this method again", { exact: true })).toBeVisible();

  await savePdf(original);
  const response = await page.request.get(`/api/library?course_id=${courseId}`);
  expect(response.ok()).toBe(true);
  const catalog = (await response.json()) as { documents: LibraryDocument[] };
  const pdfs = catalog.documents.filter(({ kind }) => kind === "pdf");
  expect(pdfs).toHaveLength(1);
  expect(pdfs[0].revisions).toHaveLength(2);

  await page.setViewportSize({ width: 390, height: 840 });
  await expect(page.getByRole("figure", { name: "Original page 1" })).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

  await page.setViewportSize({ width: 1280, height: 900 });
  await page.getByLabel("Search mode").selectOption("pages");
  const contents = page.getByRole("searchbox", { name: "Search page text" });
  await contents.fill("Abgabe");
  await page.getByRole("button", { name: "Search pages", exact: true }).click();
  const hits = page.getByRole("region", { name: "Page search results" });
  await hits.getByRole("button", { name: /exercise\.pdf.*Original page 1/ }).click();
  await expect(page.getByText("Page 1 of 1", { exact: true })).toBeVisible();
  await contents.fill("do thi");
  await page.getByRole("button", { name: "Search pages", exact: true }).click();
  const legacyHit = hits.getByRole("button", { name: /Prüfung notes.*Original page 17/ });
  await legacyHit.click();
  const originalPage17 = page.getByRole("heading", { name: "Text from original page 17" });
  await expect(originalPage17).toBeVisible();
  await page.getByRole("button", { name: "Previous page", exact: true }).click();
  await expect(originalPage17).toBeHidden();
  await legacyHit.click();
  await expect(originalPage17).toBeVisible();
  await page.route("**/api/assistant/status", (route) =>
    route.fulfill({ json: { ready: true } }),
  );
  await page.route("**/api/assistant/ask", (route) =>
    route.fulfill({
      json: {
        answer: "The terminology is explained on page 17.",
        supported: true,
        citations: [{
          id: "1",
          material_id: materialId,
          name: "Prüfung notes",
          page: 17,
          quote: "Đồ thị and graph",
          text: "Đồ thị and graph",
          source_url: "",
        }],
      },
    }),
  );
  await page.getByRole("navigation").getByRole("button", { name: "Assistant" }).click();
  await page.getByLabel("Module", { exact: true }).selectOption(courseId);
  await page.getByLabel("Your question").fill("What is the graph terminology?");
  await page.getByRole("button", { name: "Ask local AI", exact: true }).click();
  await page.getByRole("button", { name: "Read cited page" }).click();
  await expect(page.getByRole("heading", { name: "Text from original page 17" })).toBeVisible();
  await expect(page.getByLabel("Go to page")).toHaveValue("2");
  await expect(page.getByText("Đồ thị and graph", { exact: true })).toBeVisible();

  const mappedMaterial = await page.request.post("/api/materials", {
    headers,
    data: {
      course_id: courseId,
      name: "Mapped fixture",
      pages: [{ page: 2, text: "Text at the indexed page" }],
    },
  });
  expect(mappedMaterial.ok()).toBe(true);
  const { id: mappedId } = await mappedMaterial.json();
  const mappedPdf = "tests/fixtures/blank-page.pdf";
  const mappedBytes = readFileSync(mappedPdf);
  const sha256 = createHash("sha256").update(mappedBytes).digest("hex");
  await page.route("**/api/library?course_id=*", async (route) => {
    const response = await route.fetch();
    const body = await response.json() as { documents: LibraryDocument[] };
    const mapped = body.documents.find(({ id }) => id === mappedId);
    if (mapped) mapped.mapped_sha256 = sha256;
    await route.fulfill({ response, json: body });
  });
  let stale = false;
  await page.route(`**/api/library/mapped/${mappedId}/original`, (route) => {
    expect(route.request().headers()["x-unilens-expected-sha256"]).toBe(sha256);
    return route.fulfill({
      path: mappedPdf,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Length": String(mappedBytes.length),
        "X-UniLens-Original-SHA256": stale ? "0".repeat(64) : sha256,
      },
    });
  });
  await page.getByRole("navigation").getByRole("button", { name: "Library" }).click();
  await page.getByRole("button", { name: /Mapped fixture/ }).click();
  await page.getByRole("button", { name: "Open mapped original" }).click();
  await expect(page.getByRole("figure", { name: "Original page 2" })).toBeVisible();
  await page.getByRole("button", { name: "Back to saved text" }).click();
  await expect(page.getByText("Text at the indexed page", { exact: true })).toBeVisible();
  stale = true;
  await page.getByRole("button", { name: "Open mapped original" }).click();
  await expect(page.getByRole("alert")).toContainText("The mapped original could not be verified");
});
