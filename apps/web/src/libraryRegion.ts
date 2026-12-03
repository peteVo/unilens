import type { PageViewport, PDFPageProxy } from "pdfjs-dist";
import { annotationRegion, type AnnotationRegion } from "../../../packages/core/annotations";
import {
  libraryContextMaxQuotes,
  libraryContextQuoteChars,
} from "../../../packages/core/library-context";
import { libraryTextPageChars } from "../../../packages/core/library-text";

type TextRun = Extract<
  Awaited<ReturnType<PDFPageProxy["getTextContent"]>>["items"][number],
  { str: string }
>;
type Rectangle = { left: number; top: number; right: number; bottom: number };

function runWithinRegion(item: TextRun, viewport: PageViewport, region: Rectangle) {
  const [a, b, c, d, x, y] = item.transform;
  if (![a, b, c, d, x, y, item.width, item.height].every(Number.isFinite) ||
    item.width <= 0 || item.height <= 0) return false;

  const horizontal = Math.hypot(a, b);
  const vertical = Math.hypot(c, d);
  if (!Number.isFinite(horizontal) || !Number.isFinite(vertical) || !horizontal || !vertical)
    return false;
  const down = item.dir === "ttb";
  const alongX = down ? -c * (item.height / vertical) : a * (item.width / horizontal);
  const alongY = down ? -d * (item.height / vertical) : b * (item.width / horizontal);
  const crossX = down ? a * (item.width / horizontal) : c * (item.height / vertical);
  const crossY = down ? b * (item.width / horizontal) : d * (item.height / vertical);

  // Estimate the box from the run advance and font height. Quote the run only when
  // the selection contains the whole box.
  const crossStart = down ? -0.5 : -0.2;
  const crossEnd = down ? 0.5 : 0.8;
  for (const advance of [0, 1]) {
    for (const cross of [crossStart, crossEnd]) {
      const [left, top] = viewport.convertToViewportPoint(
        x + alongX * advance + crossX * cross,
        y + alongY * advance + crossY * cross,
      );
      if (!(left >= region.left && left <= region.right &&
        top >= region.top && top <= region.bottom)) return false;
    }
  }
  return true;
}

function prefix(text: string, limit: number) {
  if (text.length <= limit) return text;
  const left = text.charCodeAt(limit - 1);
  const right = text.charCodeAt(limit);
  const splitPair = left >= 0xd800 && left <= 0xdbff && right >= 0xdc00 && right <= 0xdfff;
  return text.slice(0, splitPair ? limit - 1 : limit);
}

export async function readLibraryRegion(
  page: PDFPageProxy,
  region: AnnotationRegion,
  signal: AbortSignal,
): Promise<string[]> {
  signal.throwIfAborted();
  const viewport = page.getViewport({ scale: 1 });
  const { width, height } = viewport;
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0 ||
    !annotationRegion.safeParse(region).success) return [];
  // The rendered canvas and picker use the page's default rotation and crop box.
  const rectangle = {
    left: region.left * width,
    top: region.top * height,
    right: (region.left + region.width) * width,
    bottom: (region.top + region.height) * height,
  };

  const readSignal = AbortSignal.any([signal, AbortSignal.timeout(10_000)]);
  const reader = page.streamTextContent().getReader();
  const cancel = () => { void reader.cancel().catch(() => undefined); };
  readSignal.addEventListener("abort", cancel, { once: true });
  const quotes: string[] = [];
  let used = 0;
  let value = "";
  let separator = "";
  let itemsRemaining = 10_000;
  let scanRemaining = libraryTextPageChars;
  function flush() {
    const quote = value.trim();
    if (quote) {
      quotes.push(quote);
      used += quote.length;
    }
    value = "";
    separator = "";
  }

  try {
    readSignal.throwIfAborted();
    outer: while (itemsRemaining > 0 && scanRemaining > 0) {
      const { value: chunk, done } = await reader.read();
      readSignal.throwIfAborted();
      if (done) break;
      for (const item of chunk.items) {
        if (itemsRemaining-- <= 0 || scanRemaining <= 0) break outer;
        if (!("str" in item)) continue;
        const text = prefix(item.str, scanRemaining);
        scanRemaining -= item.str.length + 1;
        const suffix = item.hasEOL ? "\n" : " ";
        if (!text.trim()) {
          if (value) separator = prefix(separator + text + suffix, libraryContextQuoteChars);
          continue;
        }
        if (!runWithinRegion(item, viewport, rectangle)) {
          flush();
          if (quotes.length === libraryContextMaxQuotes) break outer;
          continue;
        }

        // Preserve readLibraryPage's spaces and line breaks. An excluded nonblank
        // run starts a separate quote.
        const addition = value ? separator + text : text.trimStart();
        const available = libraryContextQuoteChars - used - value.length;
        value += prefix(addition, available);
        separator = suffix;
        if (addition.length >= available) break outer;
      }
    }
    flush();
    return quotes;
  } finally {
    readSignal.removeEventListener("abort", cancel);
    cancel();
  }
}
