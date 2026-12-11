import { afterEach, expect, test, vi } from "vitest";
import { translateLibraryPage } from "../apps/api/page-translator";
import {
  libraryTranslationOutputChars,
  libraryTranslationSourceChars,
} from "../packages/core/library-translation";

type Unit = { id: string; text: string };
type Result = Unit & { uncertain: boolean };
const signal = () => new AbortController().signal;
const statusUrl = "http://127.0.0.1:11434/api/status";
const chatUrl = "http://127.0.0.1:11434/api/chat";

function mockTranslator(translate: (units: Unit[]) => Result[]) {
  const submitted: Unit[][] = [];
  const prompts: string[] = [];
  const fetcher = vi.fn<typeof fetch>(async (url, init) => {
    if (url === statusUrl) return Response.json({ cloud: { disabled: true } });
    expect(url).toBe(chatUrl);
    const { messages } = JSON.parse(String(init?.body)) as {
      messages: { role: string; content: string }[];
    };
    expect(messages.map(({ role }) => role)).toEqual(["system", "user"]);
    prompts.push(messages[0].content);
    const { units } = JSON.parse(messages[1].content) as { units: Unit[] };
    submitted.push(units);
    return Response.json({
      done: true,
      message: { content: JSON.stringify({ units: translate(units) }) },
    });
  });
  vi.stubGlobal("fetch", fetcher);
  return { fetcher, prompts, submitted };
}

afterEach(() => vi.unstubAllGlobals());

test("translates selectable prose and retains original notation and unreliable number changes", async () => {
  const source = "Methodenüberblick\r\n" +
    "  ∑ xᵢ = n  \r\n" +
    "Abgabe am 20.10.2026\r\n" +
    "Schritt 3 wiederholen";
  const { fetcher, prompts, submitted } = mockTranslator(([first, date, step]) => [
    { ...first, text: "Tổng quan phương pháp", uncertain: false },
    { ...date, text: "Nộp vào ngày 20 tháng 10 năm 2026", uncertain: false },
    { ...step, text: "Lặp lại bước 4", uncertain: false },
  ]);
  const result = await translateLibraryPage("fixture", source, "de", "vi", signal());
  expect(result).toEqual({
    text: "Tổng quan phương pháp\r\n  ∑ xᵢ = n  \r\nNộp vào ngày 20 tháng 10 năm 2026\r\nSchritt 3 wiederholen",
    partial: false,
    preserved: true,
    uncertain: true,
  });
  expect(submitted).toEqual([[
    { id: "1", text: "Methodenüberblick" },
    { id: "2", text: "Abgabe am 20.10.2026" },
    { id: "3", text: "Schritt 3 wiederholen" },
  ]]);
  expect(prompts[0]).toContain("from German into Vietnamese");
  expect(fetcher.mock.calls.map(([url]) => url)).toEqual([statusUrl, chatUrl]);
});

test("copies a notation-only page without inference and honors a canceled request", async () => {
  const { fetcher } = mockTranslator(() => []);
  const source = "$x^2 + y^2 = z^2$\n\n√2 ≈ 1.414";
  expect(await translateLibraryPage("fixture", source, "en", "de", signal())).toEqual({
    text: source,
    partial: false,
    preserved: true,
    uncertain: false,
  });
  const request = new AbortController();
  request.abort();
  await expect(translateLibraryPage("fixture", "Graph", "en", "de", request.signal))
    .rejects.toMatchObject({ name: "AbortError" });
  expect(fetcher).not.toHaveBeenCalled();
});

test("marks source truncation, output overflow and the maximum batch count", async () => {
  const { submitted } = mockTranslator((units) =>
    units.map((unit) => ({ ...unit, text: "B".repeat(4_000), uncertain: false })));
  const source = "A".repeat(libraryTranslationSourceChars + 1);
  const result = await translateLibraryPage("fixture", source, "en", "de", signal());
  expect(result.text).toHaveLength(libraryTranslationOutputChars);
  expect(result.partial).toBe(true);
  expect(submitted.flat().map(({ text }) => text).join("")).toHaveLength(libraryTranslationSourceChars);

  const tinyBatches = mockTranslator((units) =>
    units.map((unit) => ({ ...unit, text: "B", uncertain: false })));
  const manyLines = "A\n".repeat(110);
  const batched = await translateLibraryPage("fixture", manyLines, "en", "de", signal());
  expect(tinyBatches.submitted).toHaveLength(8);
  expect(batched.partial).toBe(true);
});

test("rejects a provider reply with missing or reordered source units", async () => {
  mockTranslator((units) => units.reverse().map((unit) => ({ ...unit, uncertain: false })));
  await expect(translateLibraryPage("fixture", "first\nsecond", "en", "de", signal()))
    .rejects.toThrow("Invalid translation unit");
  mockTranslator(() => []);
  await expect(translateLibraryPage("fixture", "first\nsecond", "en", "de", signal()))
    .rejects.toThrow("Missing translation units");
});

test("preserves layout-sensitive table rows and logic notation verbatim and marks uncertainty", async () => {
  const source = [
    "Method | Time | Space",
    "BFS\tO(V+E)\tO(V)",
    "DFS   O(V+E)   O(V)",
    "∀x ∈ ℝ → ∃y",
    "Overview of  the lecture.",
  ].join("\n");
  const { submitted } = mockTranslator((units) =>
    units.map((unit) => ({ ...unit, text: "Überblick über die Vorlesung.", uncertain: false })),
  );
  const result = await translateLibraryPage("fixture", source, "en", "de", signal());
  expect(submitted).toEqual([[{ id: "1", text: "Overview of  the lecture." }]]);
  expect(result).toEqual({
    text: [
      "Method | Time | Space",
      "BFS\tO(V+E)\tO(V)",
      "DFS   O(V+E)   O(V)",
      "∀x ∈ ℝ → ∃y",
      "Überblick über die Vorlesung.",
    ].join("\n"),
    partial: false,
    preserved: true,
    uncertain: true,
  });

  const tableOnly = "Column A | Column B\nAlpha\tBeta";
  const { fetcher } = mockTranslator(() => []);
  expect(await translateLibraryPage("fixture", tableOnly, "en", "de", signal())).toEqual({
    text: tableOnly,
    partial: false,
    preserved: true,
    uncertain: true,
  });
  expect(fetcher).not.toHaveBeenCalled();

  const nonTableCases = "Overview |\nCol A   Col B\n|a| = |b|";
  const { submitted: nonTableSubmitted } = mockTranslator((units) =>
    units.map((unit) => ({ ...unit, text: unit.text, uncertain: false })),
  );
  expect(await translateLibraryPage("fixture", nonTableCases, "en", "de", signal())).toEqual({
    text: nonTableCases,
    partial: false,
    preserved: true,
    uncertain: false,
  });
  expect(nonTableSubmitted).toEqual([[
    { id: "1", text: "Overview |" },
    { id: "2", text: "Col A   Col B" },
  ]]);
});
