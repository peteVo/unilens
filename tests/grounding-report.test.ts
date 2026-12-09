import { afterEach, expect, it, vi } from "vitest";
import * as materials from "../packages/core/materials";
import { courseMaterials, fieldCourse, fieldQuestion, unsupportedQuestion } from "./fixtures/grounded-eval";
import { runGroundingReport } from "../scripts/evaluate-grounding";

afterEach(() => { vi.restoreAllMocks(); });

async function run() {
  const lines: string[] = [];
  const status = await runGroundingReport(line => lines.push(line));
  expect(lines).toHaveLength(1);
  return { status, line: lines[0], report: JSON.parse(lines[0]) };
}

it("reports stable multilingual lexical recall, grounded citations, and both forms of expected abstention", async () => {
  const first = await run(), second = await run();
  expect(first.status).toBe(0);
  expect(first.line).toBe(second.line);
  expect(first.report).toEqual({
    suite: "unilens-synthetic-grounding-v1",
    provider: "deterministic scripted fixture; not model quality",
    retriever: "selectPassages (lexical; fixture course filter)",
    counts: { questions: 5, supported: 3, unsupported: 1, wrongModule: 1, providerCalls: 4 },
    retrieval: { k: 1, hits: 3, total: 3, recallAtK: 1 },
    sourcePageCitations: { correct: 3, total: 3, rate: 1 },
    supported: ["en", "de", "vi"].map(language => ({ language, retrieved: true, cited: true })),
    unsupportedAbstained: true, wrongModuleIsolated: true, passed: true,
  });
});

it("marks a wrong returned source page as a regression and exits nonzero, even for correct text", async () => {
  const select = materials.selectPassages;
  vi.spyOn(materials, "selectPassages").mockImplementationOnce((...args) =>
    select(...args).map(p => ({ ...p, page: 777 })));
  const result = await run();
  expect(result.status).toBe(1);
  expect(result.report).toMatchObject({ passed: false, retrieval: { hits: 2, total: 3 },
    sourcePageCitations: { correct: 2, total: 3 }, unsupportedAbstained: true, wrongModuleIsolated: true });
});

it("cannot pass abstention by dropping related evidence or returning another fixture module’s passages", async () => {
  const select = materials.selectPassages;
  vi.spyOn(materials, "selectPassages").mockImplementation((rows, question) => {
    if (question === unsupportedQuestion) return [];
    if (question === fieldQuestion) return select(courseMaterials.filter(m => m.course_id === fieldCourse), question);
    return select(rows, question);
  });
  const result = await run();
  expect(result.status).toBe(1);
  expect(result.report).toMatchObject({ passed: false, unsupportedAbstained: false, wrongModuleIsolated: false,
    retrieval: { hits: 3 }, sourcePageCitations: { correct: 3 } });
});

it("returns a bounded nonzero report on an evaluator error without printing inputs", async () => {
  vi.spyOn(materials, "selectPassages").mockImplementationOnce(() => { throw Error("synthetic internal marker"); });
  const result = await run();
  expect(result.status).toBe(1);
  expect(result.report).toEqual({ suite: "unilens-synthetic-grounding-v1", passed: false, error: "fixture-evaluation-failed" });
  expect(result.line).not.toContain("internal marker");
});
