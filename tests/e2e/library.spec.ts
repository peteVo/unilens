import { readFileSync } from "node:fs";
import { copyFile, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import os from "node:os";
import path from "node:path";
import { expect, test } from "@playwright/test";
import type { LibraryContextQuestion } from "../../packages/core/library-context";
import type { LibraryDocument } from "../../packages/core/library";
import type { LibraryPageTranslation, LibraryTranslationRequest } from "../../packages/core/library-translation";
import { libraryVisualPngBytes, libraryVisualRegionSide, type LibraryVisualQuestion } from "../../packages/core/library-visual";

test("folder import previews nested PDFs, keeps completed files on stop and retries without duplicates", async ({ page, baseURL }) => {
  const headers = { Origin: new URL(baseURL!).origin };
  const registered = await page.request.post("/api/auth/register", {
    headers, data: { email: `folder-${Date.now()}@example.test`, password: "a-local-test-password-123" },
  });
  expect(registered.ok()).toBe(true);
  const created = await page.request.post("/api/courses", { headers, data: { name: "Folder module" } });
  expect(created.ok()).toBe(true);
  const { id } = await created.json();
  const scratch = await mkdtemp(path.join(os.tmpdir(), "unilens-folder-test-"));
  const uploads = "**/api/library/uploads";
  let release!: () => void;
  const blocked = new Promise<void>((resolve) => { release = resolve; });
  try {
    const subfolder = path.join(scratch, "02-Übungen");
    await mkdir(subfolder);
    await copyFile("tests/fixtures/blank-page.pdf", path.join(scratch, "01-Lecture.pdf"));
    await copyFile("tests/fixtures/exercise.pdf", path.join(subfolder, "Übung.pdf"));
    await writeFile(path.join(subfolder, "notes.txt"), "Synthetic non-PDF");
    await page.goto("/");
    await page.getByRole("navigation").getByRole("button", { name: "Library" }).click();
    await page.getByText("Import PDF folder", { exact: true }).click();
    const picker = page.getByLabel("Folder of PDFs");
    await picker.setInputFiles(scratch);
    await expect(page.getByText("2 PDFs selected, including subfolders.")).toBeVisible();
    await expect(page.getByText(/Skipped 1 entries/)).toBeVisible();
    const catalog = async () => (await (await page.request.get(`/api/library?course_id=${id}`)).json()).documents as LibraryDocument[];
    expect(await catalog()).toHaveLength(0);

    let uploadsSeen = 0;
    await page.route(uploads, async (route) => {
      uploadsSeen++;
      const { name } = route.request().postDataJSON();
      if (name === "Übung.pdf") {
        await blocked;
        await route.abort().catch(() => undefined);
      } else {
        await route.continue();
      }
    });
    const submit = page.getByRole("button", { name: "Copy PDFs to this module" });
    await submit.click();
    await expect.poll(() => uploadsSeen).toBe(2);
    await page.getByRole("button", { name: "Stop upload" }).click();
    await expect(page.getByRole("status").filter({ hasText: "1 PDFs available in this module. 1 remain in the batch." })).toBeVisible();
    release();
    await page.unroute(uploads);
    expect((await catalog()).map(({ name }) => name)).toEqual(["01-Lecture.pdf"]);

    await page.getByRole("button", { name: "Retry remaining PDFs" }).click();
    await expect(page.getByRole("button", { name: /Übung\.pdf/ })).toBeVisible();
    await picker.setInputFiles(scratch);
    await submit.click();
    await expect(page.getByRole("status").filter({ hasText: "2 PDFs available in this module. 0 remain in the batch." })).toBeVisible();
    expect((await catalog()).map(({ name }) => name).sort()).toEqual(["01-Lecture.pdf", "Übung.pdf"]);
    expect((await catalog()).every(({ revisions }) => !revisions[0].text_indexed)).toBe(true);
    await page.getByRole("button", { name: "Index new PDF pages" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Processed PDFs (2). Partial results (0). Failed (0)." })).toBeVisible();

    await page.reload();
    await page.getByRole("navigation").getByRole("button", { name: "Library" }).click();
    await page.getByLabel("Search mode").selectOption("pages");
    await page.getByLabel("Search page text").fill("Abgabe");
    await page.getByRole("button", { name: "Search pages" }).click();
    await page.getByRole("button", { name: /Übung\.pdf.*Original page 1/ }).click();
    await expect(page.getByRole("figure", { name: "Original page 1" })).toBeVisible();
    expect((await catalog()).every(({ revisions }) => revisions[0].text_indexed)).toBe(true);
  } finally {
    release();
    await rm(scratch, { recursive: true, force: true, maxRetries: 5 });
  }
});

test("page translation preserves the original and uses the selected page and language pair", async ({ page, baseURL }) => {
  const headers = { Origin: new URL(baseURL!).origin };
  const registered = await page.request.post("/api/auth/register", {
    headers, data: { email: `translation-${Date.now()}@example.test`, password: "a-local-test-password-123" },
  });
  expect(registered.ok()).toBe(true);
  const created = await page.request.post("/api/courses", { headers, data: { name: "Translation module" } });
  expect(created.ok()).toBe(true);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.getByRole("navigation").getByRole("button", { name: "Library" }).click();
  await page.getByText("Import PDF", { exact: true }).click();
  await page.getByLabel("PDF file · up to 10 MB and 200 pages").setInputFiles("tests/fixtures/translation-export.pdf");
  await page.getByRole("button", { name: "Save PDF", exact: true }).click();
  await expect(page.getByText("PDF saved in this module.", { exact: true })).toBeVisible();
  const original = page.getByRole("figure", { name: "Original page 1" });
  await expect(original).toBeVisible();
  const canvas = original.locator("canvas");
  const originalPixels = await canvas.evaluate((element) => (element as HTMLCanvasElement).toDataURL());
  const revision = await page.getByLabel("PDF revision").inputValue();
  const path = `/api/library/revisions/${revision}/translation`;
  const requested: LibraryTranslationRequest = { page: 1, source_language: "en", target_language: "vi" };
  const requestedScan = { ...requested, page: 3 };
  const saved = {
    status: "ready", text: "Nộp bài trước ngày 20.10.2026.\n\nMethod | Time | Space\n\nx² + y² = 1", partial: true, uncertain: true, preserved: true,
  } as const;
  const scanEnding = "Đây là dòng cuối của bản dịch từ ảnh quét.";
  const savedScan = {
    status: "ready",
    text: Array.from({ length: 95 }, () => "Đoạn giải thích phương trình trên trang gốc.").concat(scanEnding).join("\n"),
    partial: false, uncertain: true, preserved: false, ocr: true,
  } as const;
  let state: LibraryPageTranslation["status"] = "stale";
  let scanState: LibraryPageTranslation["status"] = "unavailable";
  const lookups: LibraryTranslationRequest[] = [];
  const posts: LibraryTranslationRequest[] = [];
  const scans: { page: number; png_base64: string }[] = [];
  await page.route(path + "-ocr", async (route) => {
    expect(route.request().method()).toBe("POST");
    const scan = route.request().postDataJSON() as typeof scans[number];
    expect(scan.page).toBe(3);
    scans.push(scan);
    if (scans.length === 1) return route.fulfill({ status: 503, json: { error: "Local OCR is unavailable." } });
    scanState = "untranslated";
    return route.fulfill({ json: { page: 3, status: "ready" } });
  });
  let releaseCanceled!: () => void;
  let finishCanceled!: () => void;
  const pendingRelease = new Promise<void>((resolve) => { releaseCanceled = resolve; });
  const pendingFinished = new Promise<void>((resolve) => { finishCanceled = resolve; });
  await page.route(/\/api\/library\/revisions\/[^/]+\/translation(?:\?|$)/, async (route) => {
    const url = new URL(route.request().url());
    expect(url.pathname).toBe(path);
    if (route.request().method() === "GET") {
      const input = {
        page: Number(url.searchParams.get("page")), source_language: url.searchParams.get("source_language"),
        target_language: url.searchParams.get("target_language"),
      } as LibraryTranslationRequest;
      lookups.push(input);
      if (input.page === 2) return route.fulfill({ json: { ...input, status: "unavailable" } });
      if (input.target_language === "en") return route.fulfill({ json: { ...input, status: "untranslated" } });
      if (input.page === 3)
        return route.fulfill({ json: { ...input, ...(scanState === "ready" ? savedScan : { status: scanState }) } });
      expect(input).toEqual(requested);
      return route.fulfill({ json: { ...input, ...(state === "ready" ? saved : { status: state }) } });
    }
    expect(route.request().method()).toBe("POST");
    expect(url.search).toBe("");
    const input = route.request().postDataJSON() as LibraryTranslationRequest;
    if (input.page === 3) {
      expect(input).toEqual(requestedScan);
      expect(scanState).toBe("untranslated");
      posts.push(input);
      scanState = "ready";
      return route.fulfill({ json: { ...input, ...savedScan } });
    }
    expect(input).toEqual(requested);
    posts.push(input);
    if (posts.length === 1) {
      state = "running";
      await pendingRelease;
      await route.fulfill({ json: { ...input, ...saved, text: "Late canceled translation" } }).catch(() => undefined);
      finishCanceled();
      return;
    }
    state = "ready";
    return route.fulfill({ json: { ...input, ...saved } });
  });

  const translation = page.getByRole("region", { name: "Page 1 translation" });
  const sourceLanguage = translation.getByLabel("Source language");
  const targetLanguage = translation.getByLabel("Target language");
  await expect(translation).toHaveCount(0);
  await page.getByRole("button", { name: "Show page translation" }).click();
  await expect(translation.getByRole("heading")).toBeFocused();
  await expect(translation.getByText("There is no saved translation for this page.")).toBeVisible();
  expect(lookups).toEqual([{ page: 1, source_language: "de", target_language: "en" }]);
  expect(posts).toHaveLength(0);
  await sourceLanguage.selectOption("en");
  await expect(translation.getByText("Choose different source and target languages.")).toBeVisible();
  await targetLanguage.selectOption("vi");
  await expect(translation.getByText(/The saved translation is out of date/)).toBeVisible();
  expect(posts).toHaveLength(0);

  try {
    const requestedFirst = page.waitForRequest((request) => new URL(request.url()).pathname === path && request.method() === "POST");
    await translation.getByRole("button", { name: "Translate page" }).click();
    const pending = await requestedFirst;
    await expect.poll(() => posts.length).toBe(1);
    const stopped = page.waitForEvent("requestfailed", { predicate: (request) => request === pending });
    await translation.getByRole("button", { name: "Stop waiting for translation" }).click();
    await stopped;
    const check = translation.getByRole("button", { name: "Check translation status" });
    await check.click();
    await expect(translation.getByText("A translation for this page is running.")).toBeVisible();
    state = "failed";
    await check.click();
    await expect(translation.getByRole("alert")).toHaveText("This page could not be translated.");
    await translation.getByRole("button", { name: "Retry translation" }).click();
    const translatedText = translation.locator("p[lang=vi]");
    await expect(translatedText).toBeVisible();
    expect(await translatedText.textContent()).toBe(saved.text);
    expect(posts).toEqual([requested, requested]);
    releaseCanceled();
    await pendingFinished;
    await expect(translation.getByText("Late canceled translation")).toHaveCount(0);
    await expect(translation.getByText("This translation covers only part of the original page.")).toBeVisible();
    await expect(translation.getByText("Some of the translation is uncertain. Check the original page.")).toBeVisible();
    await expect(translation.getByText("Some source text or notation was preserved.")).toBeVisible();
    expect(await canvas.evaluate((element) => (element as HTMLCanvasElement).toDataURL())).toBe(originalPixels);

    const [originalDesktop, translationDesktop] = await Promise.all([original.boundingBox(), translation.boundingBox()]);
    expect(translationDesktop!.x).toBeGreaterThan(originalDesktop!.x + originalDesktop!.width);
    expect(translationDesktop!.y).toBe(originalDesktop!.y);
    await page.setViewportSize({ width: 390, height: 840 });
    const [originalMobile, translationMobile] = await Promise.all([original.boundingBox(), translation.boundingBox()]);
    expect(translationMobile!.y).toBeGreaterThan(originalMobile!.y + originalMobile!.height);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

    await page.getByLabel("Go to page").selectOption("3");
    const scanned = page.getByRole("region", { name: "Page 3 translation" });
    const previewScan = scanned.getByRole("button", { name: "Preview scanned page" });
    await previewScan.click();
    const scanPreview = scanned.getByRole("img", { name: "Preview of scanned original page 3" });
    await expect(scanPreview).toBeVisible();
    expect(scans).toHaveLength(0);
    await scanned.getByRole("button", { name: "Close scanned page preview" }).click();
    await expect(scanPreview).toHaveCount(0);
    await expect(previewScan).toBeFocused();
    await previewScan.click();
    const recognize = scanned.getByRole("button", { name: "Recognize page text locally" });
    await expect(recognize).toBeEnabled();
    const previewUri = await scanPreview.getAttribute("src");
    const png = Buffer.from(previewUri!.split(",")[1], "base64");
    expect(png.toString("ascii", 12, 16)).toBe("IHDR");
    expect(png.readUInt32BE(16)).toBeLessThanOrEqual(libraryVisualRegionSide);
    expect(png.length).toBeLessThanOrEqual(libraryVisualPngBytes);
    expect(scans).toHaveLength(0);
    await recognize.click();
    await expect(scanned.getByRole("alert")).toContainText("Local OCR is unavailable.");
    await recognize.click();
    const translateScan = scanned.getByRole("button", { name: "Translate page" });
    await expect(translateScan).toBeFocused();
    expect(scans).toEqual(Array.from({ length: 2 }, () => ({ page: 3, png_base64: previewUri!.split(",")[1] })));
    expect(posts).toEqual([requested, requested]);
    await translateScan.click();
    await expect(scanned.getByText("OCR text · check against the original")).toBeVisible();
    await expect(scanned.getByText(/Some of the translation is uncertain/)).toBeVisible();
    await page.getByLabel("Go to page").selectOption("1");
    await expect(translatedText).toBeVisible();

    await page.evaluate(() => { window.print = () => { document.body.dataset.exportPrint = "called"; }; });
    const exportButton = translation.getByRole("button", { name: "Export translated PDF pages" });
    await exportButton.click();
    const dialog = page.getByRole("dialog", { name: "Export translated PDF pages" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByLabel("First original page")).toHaveValue("1");
    await dialog.getByLabel("Last original page").fill("3");
    await dialog.getByRole("button", { name: "Prepare preview" }).click();
    await expect(dialog.getByText("Pages without a saved translation: 2")).toBeVisible();
    const images = dialog.getByRole("img", { name: /^Original page/ });
    await expect(images).toHaveCount(2);
    await expect(images.first()).toHaveAttribute("src", originalPixels);
    await expect(dialog.getByRole("img", { name: "Original page 3" })).toHaveJSProperty("naturalWidth", 1200);
    expect(await dialog.evaluate((element) => element.scrollWidth)).toBeLessThanOrEqual(390);
    expect(lookups.slice(-3)).toEqual([1, 2, 3].map((page) => ({ ...requested, page })));
    expect(posts).toEqual([requested, requested, requestedScan]);
    const print = dialog.getByRole("button", { name: "Print or save PDF" });
    await expect(print).toBeFocused();
    await print.click();
    await expect(page.locator("body")).toHaveAttribute("data-export-print", "called");

    await page.setViewportSize({ width: 1440, height: 900 });
    const bytes = await page.pdf({ format: "A4", printBackground: true });
    await test.info().attach("synthetic translation export", { body: bytes, contentType: "application/pdf" });
    const { getDocument, OPS } = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const printed = getDocument({ data: new Uint8Array(bytes), useSystemFonts: false });
    try {
      const pdf = await printed.promise;
      const text: string[] = [];
      const imagePages: number[] = [];
      for (let index = 1; index <= pdf.numPages; index++) {
        const outputPage = await pdf.getPage(index);
        const content = await outputPage.getTextContent();
        // Browser-generated continuation sheets need their own print margins.
        const { height } = outputPage.getViewport({ scale: 1 });
        for (const item of content.items) {
          if ("str" in item && item.str.trim()) {
            expect(item.transform[5] + item.height, `top inset on printed page ${index}`).toBeLessThanOrEqual(height - 18);
            expect(item.transform[5], `bottom inset on printed page ${index}`).toBeGreaterThanOrEqual(18);
          }
        }
        text.push(content.items.flatMap((item) => "str" in item ? [item.str] : []).join(" "));
        const operators = await outputPage.getOperatorList();
        if (operators.fnArray.some((op) => op === OPS.paintImageXObject || op === OPS.paintInlineImageXObject))
          imagePages.push(index);
      }
      expect(pdf.numPages).toBeGreaterThan(2);
      expect(imagePages).toEqual([1, 2]);
      expect(text[0]).toContain("Partial export of original pages 1–3");
      expect(text[0]).toContain("Pages without a saved translation: 2");
      expect(text[0]).toContain("Original page 1");
      expect(text[0]).toContain(revision);
      expect(text[0]).toContain("Nộp bài trước ngày 20.10.2026.");
      expect(text[0]).toContain("Method | Time | Space");
      expect(text[0]).toContain("x² + y² = 1");
      expect(text[0]).toContain("Some source text or notation was preserved.");
      expect(text[1]).toContain("Original page 3");
      expect(text[1]).toContain("OCR text");
      expect(text.at(-1)).toContain(scanEnding);
      expect(text.join(" ")).not.toMatch(/Original page 2|Prepare preview|Translation module/);
    } finally {
      await printed.destroy();
    }

    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(exportButton).toBeFocused();
    await page.getByRole("button", { name: "Next page", exact: true }).click();
    const blankPage = page.getByRole("region", { name: "Page 2 translation" });
    await expect(blankPage.getByLabel("Source language")).toHaveValue("en");
    await expect(blankPage.getByLabel("Target language")).toHaveValue("vi");
    await expect(blankPage.getByText("Selectable text for this page is unavailable.")).toBeVisible();
    await blankPage.getByRole("button", { name: "Check translation status" }).click();
    await expect(blankPage.getByText("Selectable text for this page is unavailable.")).toBeVisible();
    await page.getByRole("button", { name: "Previous page", exact: true }).click();
    await expect(translatedText).toBeVisible();
    expect(posts).toEqual([requested, requested, requestedScan]);
    expect(lookups.at(-1)).toEqual(requested);
  } finally {
    releaseCanceled();
  }
});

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
  let visualModeChecks = 0;
  await page.route("**/api/library/visual-mode", (route) => {
    expect(route.request().method()).toBe("GET");
    visualModeChecks++;
    return route.fulfill({ json: { enabled: true } });
  });

  await page.goto("/");
  await page.getByRole("navigation").getByRole("button", { name: "Library" }).click();
  const titles = page.getByRole("searchbox", { name: "Search document titles" });
  await titles.fill("prufung");
  await page.getByRole("button", { name: /Prüfung notes/ }).click();
  await expect(page.getByRole("heading", { name: "Text from original page 4" })).toBeVisible();
  await page.getByRole("button", { name: "Next page", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Text from original page 17" })).toBeVisible();
  await expect(page.getByText("Đồ thị and graph", { exact: true })).toBeVisible();
  expect(visualModeChecks).toBe(0);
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
  const paragraph = page.locator(".library-transcript");
  await expect(paragraph).toContainText("Abgabe bis zum 20.10.2026");
  async function selectTranscript() {
    await paragraph.evaluate((text) => {
      const range = document.createRange();
      range.selectNodeContents(text);
      window.getSelection()!.removeAllRanges();
      window.getSelection()!.addRange(range);
    });
  }
  await selectTranscript();
  await page.getByRole("button", { name: "Use selected text in a note" }).click();
  const annotations = page.getByRole("region", { name: "Page annotations" });
  await expect(annotations.locator("blockquote")).toContainText("Abgabe bis zum");
  const context = page.getByRole("region", { name: "Question about this selection" });
  const askEndpoint = "**/api/library/revisions/*/ask";
  const ask = context.getByRole("button", { name: "Ask local AI", exact: true });
  await selectTranscript();
  await page.getByRole("button", { name: "Ask about selected text" }).click();
  await expect(context.getByRole("heading")).toBeFocused();
  await page.route(askEndpoint, (route) => {
    const input = route.request().postDataJSON() as LibraryContextQuestion;
    expect(input.page).toBe(1);
    expect(input.evidence.kind).toBe("text");
    expect(input.evidence.quotes[0]).toContain("Abgabe bis zum 20.10.2026");
    const revision = new URL(route.request().url()).pathname.split("/").at(-2);
    return route.fulfill({ json: {
      answer: "The exercise is due on 20 October 2026 [1].",
      supported: true,
      citations: [{
        id: "1", revision_id: revision, name: "blank-page.pdf", page: 1,
        quote: input.evidence.quotes[0].trim(),
      }],
    } });
  }, { times: 1 });
  await context.getByLabel("Your question").fill("When is the exercise due?");
  await ask.click();
  await expect(context.getByText("The exercise is due on 20 October 2026 [1].")).toBeVisible();
  await context.getByRole("button", { name: /blank-page\.pdf.*Original page 1/ }).click();
  await expect(page.getByRole("figure", { name: "Original page 1" })).toBeFocused();

  // A real local API request rejects evidence from a different original page before inference.
  await page.route(askEndpoint, (route) => route.continue({
    postData: JSON.stringify({ ...route.request().postDataJSON(), page: 2 }),
  }), { times: 1 });
  await ask.click();
  await expect(context.getByText("This selection is unavailable in the PDF text index.")).toBeVisible();

  await annotations.getByText("Set region coordinates").click();
  async function chooseRegion(left: string, top: string, width: string, height: string) {
    for (const [label, value] of [
      ["Left (%)", left], ["Top (%)", top], ["Width (%)", width], ["Height (%)", height],
    ]) await annotations.getByLabel(label).fill(value);
    await annotations.getByRole("button", { name: "Use this region" }).click();
  }
  await chooseRegion("5", "5", "75", "15");
  await page.getByRole("button", { name: "Ask about selected region" }).click();
  await expect(context.locator("blockquote")).toContainText("Abgabe bis zum 20.10.2026");
  await page.route(askEndpoint, (route) => {
    const input = route.request().postDataJSON() as LibraryContextQuestion;
    expect(input.evidence).toMatchObject({
      kind: "region", region: { left: 0.05, top: 0.05, width: 0.75, height: 0.15 },
      quotes: [expect.stringContaining("Abgabe bis zum 20.10.2026")],
    });
    return route.fulfill({ json: { answer: "", supported: false, citations: [] } });
  }, { times: 1 });
  await context.getByLabel("Your question").fill("What theorem does this explain?");
  await ask.click();
  await expect(context.getByText("The selection does not contain enough evidence for an answer.")).toBeVisible();
  await chooseRegion("10", "20", "30", "40");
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
  await page.getByRole("button", { name: "Ask about selected region" }).click();
  await expect(context.getByText("This region contains no selectable text for the local assistant.")).toBeVisible();
  await expect(ask).toHaveCount(0);

  await annotations.getByText("Set region coordinates").click();
  await chooseRegion("15", "12.5", "65", "75");
  const region = { left: 0.15, top: 0.125, width: 0.65, height: 0.75 };
  const originalFigure = page.getByRole("figure", { name: "Original page 2" });
  const sourceSize = await originalFigure.locator("canvas").evaluate((canvas: HTMLCanvasElement) => ({
    width: canvas.width, height: canvas.height,
  }));
  const selectionWidth = Math.floor((region.left + region.width) * sourceSize.width) - Math.ceil(region.left * sourceSize.width);
  const selectionHeight = Math.floor((region.top + region.height) * sourceSize.height) - Math.ceil(region.top * sourceSize.height);
  const scale = libraryVisualRegionSide / Math.max(selectionWidth, selectionHeight);
  expect(scale).toBeLessThan(1);
  const revisionId = await page.getByLabel("PDF revision").inputValue();
  const imageQuestion = page.getByRole("region", { name: "Question about this image crop" });
  const imageAskEndpoint = "**/api/library/revisions/*/ask-image";
  const imageRequests: LibraryVisualQuestion[] = [];
  let releaseCanceled = () => {};
  const canceledReply = new Promise<void>((resolve) => { releaseCanceled = resolve; });
  let markCanceledFinished = () => {};
  const canceledFinished = new Promise<void>((resolve) => { markCanceledFinished = resolve; });
  await page.route(imageAskEndpoint, async (route) => {
    expect(new URL(route.request().url()).pathname).toBe(`/api/library/revisions/${revisionId}/ask-image`);
    const request = route.request().postDataJSON() as LibraryVisualQuestion;
    imageRequests.push(request);
    const canceled = request.question === "This question will be canceled";
    if (canceled) await canceledReply;
    try {
      await route.fulfill({ json: {
        supported: true,
        answer: canceled ? "Canceled visual interpretation" : "The crop appears to show a blank area [1].",
        citation: { id: "1", revision_id: revisionId, name: "blank-page.pdf", page: 2, region },
      } });
    } catch (error) {
      if (!canceled) throw error;
    } finally {
      if (canceled) markCanceledFinished();
    }
  });
  try {
    const openImageQuestion = page.getByRole("button", { name: "Ask about region image" });
    await expect(openImageQuestion).toHaveAttribute("aria-expanded", "false");
    await openImageQuestion.click();
    await expect(openImageQuestion).toHaveAttribute("aria-expanded", "true");
    await expect(imageQuestion.getByRole("heading")).toBeFocused();
    const crop = imageQuestion.getByRole("img", { name: "Preview of the selected region" });
    await expect(crop).toBeVisible();
    const preview = await crop.getAttribute("src");
    expect(preview).toMatch(/^data:image\/png;base64,/);
    expect(visualModeChecks).toBe(1);
    const question = imageQuestion.getByLabel("Your question");
    const submit = imageQuestion.getByRole("button", { name: "Ask local AI with this image" });
    await question.fill("This question will be canceled");
    await expect(submit).toBeEnabled();
    expect(imageRequests).toHaveLength(0);
    await submit.click();
    await expect.poll(() => imageRequests.length).toBe(1);
    await imageQuestion.getByRole("button", { name: "Cancel question" }).click();
    await expect(question).toBeFocused();
    await question.fill("What is visible in this region?");
    await submit.click();
    await expect(imageQuestion.getByText("The crop appears to show a blank area [1].")).toBeVisible();
    expect(imageRequests).toHaveLength(2);
    const [, sent] = imageRequests;
    expect(sent).toEqual({
      question: "What is visible in this region?", language: "en", page: 2, region,
      png_base64: preview!.split(",")[1],
    });
    const png = Buffer.from(sent.png_base64, "base64");
    expect(png.toString("ascii", 12, 16)).toBe("IHDR");
    expect(png.length).toBeLessThanOrEqual(libraryVisualPngBytes);
    expect(png.readUInt32BE(16)).toBe(Math.floor(selectionWidth * scale));
    expect(png.readUInt32BE(20)).toBe(Math.floor(selectionHeight * scale));
    await expect(imageQuestion.getByRole("heading", { name: "Visual interpretation" })).toBeVisible();
    await expect(imageQuestion.getByText(/The model can misread images/)).toBeVisible();
    await expect(imageQuestion.locator("blockquote")).toHaveCount(0);
    await imageQuestion.getByRole("button", { name: /Show cited region on original page 2/ }).click();
    await expect(originalFigure).toBeFocused();
    const highlight = originalFigure.locator(".pdf-annotation-highlight");
    await expect(highlight).toHaveAttribute("style", /left: 15%; top: 12.5%; width: 65%; height: 75%/);
    releaseCanceled();
    await canceledFinished;
    await expect(imageQuestion.getByText("Canceled visual interpretation")).toHaveCount(0);
    await expect(imageQuestion.getByText("The crop appears to show a blank area [1].")).toBeVisible();
    await imageQuestion.getByRole("button", { name: "Close image question" }).click();
    await expect(imageQuestion).toHaveCount(0);
    await expect(openImageQuestion).toBeFocused();
    await expect(openImageQuestion).toHaveAttribute("aria-expanded", "false");
    await openImageQuestion.click();
    await openImageQuestion.click();
    await expect(imageQuestion).toHaveCount(0);
    expect(imageRequests).toHaveLength(2);
  } finally {
    releaseCanceled();
  }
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
  await expect(page.getByRole("button", { name: "Show page translation" })).toHaveCount(0);
  await page.getByRole("button", { name: "Back to saved text" }).click();
  await expect(page.getByText("Text at the indexed page", { exact: true })).toBeVisible();
  stale = true;
  await page.getByRole("button", { name: "Open mapped original" }).click();
  await expect(page.getByRole("alert")).toContainText("The mapped original could not be verified");
});
