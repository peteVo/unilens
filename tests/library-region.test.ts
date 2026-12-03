import type { PageViewport, PDFPageProxy } from "pdfjs-dist";
import { expect, test, vi } from "vitest";
import { readLibraryRegion } from "../apps/web/src/libraryRegion";
import {
  libraryContextMaxQuotes,
  libraryContextQuoteChars,
} from "../packages/core/library-context";

type Content = Awaited<ReturnType<PDFPageProxy["getTextContent"]>>;
type Run = Extract<Content["items"][number], { str: string }>;
const wholePage = { left: 0, top: 0, width: 1, height: 1 };
const cropped = {
  width: 200,
  height: 100,
  convertToViewportPoint: (x: number, y: number) => [x - 10, 112 - y],
} as PageViewport;
const rotated = {
  width: 100,
  height: 200,
  convertToViewportPoint: (x: number, y: number) => [y, x],
} as PageViewport;

function run(str: string, x: number, y: number, width = 20, hasEOL = false): Run {
  return { str, dir: "ltr", transform: [10, 0, 0, 10, x, y], width, height: 10, hasEOL, fontName: "f1" };
}

function streamingPage(viewport: PageViewport, ...chunks: Run[][]) {
  return {
    getViewport: () => viewport,
    streamTextContent: () => new ReadableStream<Content>({
      start(controller) {
        for (const items of chunks) controller.enqueue({ items, styles: {}, lang: null });
        controller.close();
      },
    }),
  } as unknown as PDFPageProxy;
}

test("region evidence preserves contiguous indexed wording and excludes runs crossing its edge", async () => {
  const first = [run("Alpha", 35, 80), run(" ", 55, 80, 0), run("Beta", 65, 80, 20, true)];
  const second = [run("Gamma", 35, 65), run("Outside edge", 115, 65, 30), run("Later", 35, 48)];
  const originals = [...first, ...second].map(({ str, hasEOL }) => str + (hasEOL ? "\n" : " ")).join("");
  const quotes = await readLibraryRegion(
    streamingPage(cropped, first, second),
    { left: 0.1, top: 0.15, width: 0.5, height: 0.55 },
    new AbortController().signal,
  );
  expect(quotes).toEqual(["Alpha   Beta\nGamma", "Later"]);
  expect(quotes.every((quote) => originals.includes(quote))).toBe(true);
});

test("region coordinates follow the rotated page and empty text supplies no evidence", async () => {
  const signal = new AbortController().signal;
  expect(await readLibraryRegion(
    streamingPage(rotated, [run("Visible line", 20, 60, 60), run("Other side", 20, 20, 60)]),
    { left: 0.45, top: 0.05, width: 0.4, height: 0.6 },
    signal,
  )).toEqual(["Visible line"]);
  expect(await readLibraryRegion(streamingPage(rotated, []), wholePage, signal)).toEqual([]);
});

test("region evidence stops at the quote and character limits", async () => {
  const signal = new AbortController().signal;
  const scattered = Array.from({ length: libraryContextMaxQuotes + 2 }, (_, index) => [
    run(`Run ${index}`, 35, 80), run("Outside", 220, 80),
  ]).flat();
  const quotes = await readLibraryRegion(streamingPage(cropped, scattered), wholePage, signal);
  expect(quotes).toEqual(Array.from({ length: libraryContextMaxQuotes }, (_, index) => `Run ${index}`));
  const prefix = "a".repeat(libraryContextQuoteChars - 1);
  expect(await readLibraryRegion(streamingPage(cropped, [run(prefix + "💡end", 35, 80)]), wholePage, signal))
    .toEqual([prefix]);
});

test("aborting an active region read cancels the PDF text stream", async () => {
  const request = new AbortController();
  const cancel = vi.fn();
  const page = {
    getViewport: () => cropped,
    streamTextContent: () => new ReadableStream<Content>({ cancel }),
  } as unknown as PDFPageProxy;
  const result = readLibraryRegion(page, wholePage, request.signal);
  request.abort();
  await expect(result).rejects.toMatchObject({ name: "AbortError" });
  expect(cancel).toHaveBeenCalledOnce();
});
