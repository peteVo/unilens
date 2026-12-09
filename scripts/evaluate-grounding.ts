// Fixed, synthetic fixture CLI: node --import tsx scripts/evaluate-grounding.ts
import path from "node:path";
import { pathToFileURL } from "node:url";
import { answerGrounded } from "../apps/api/assistant";
import type { GroundedProvider } from "../apps/api/grounded-provider";
import { selectPassages, type CourseAnswer, type Passage } from "../packages/core/materials";
import { calibrationCourse, courseMaterials, fieldCourse, fieldQuestion, supportedQuestions,
  unsupportedQuestion } from "../tests/fixtures/grounded-eval";

const k = 1; // One labeled source/page per supported question.
function retrieve(module: string, question: string) {
  return selectPassages(courseMaterials.filter(m => m.course_id === module), question);
}
function abstained(a: CourseAnswer) {
  return !a.supported && a.answer === "" && a.citations.length === 0;
}

// Scripted evidence matching, not inference. Cite the passage supplied by the actual pipeline;
// never set the source ID or page of the returned citation from the grading key.
function fixtureProvider() {
  let calls = 0;
  const provider: GroundedProvider = { async complete({ messages }) {
    calls++;
    const user = messages.find(m => m.role === "user");
    if (!user) throw new Error("Missing synthetic question payload");
    const { question, excerpts } = JSON.parse(user.content) as { question: string; excerpts: Passage[] };
    const label = supportedQuestions.find(q => q.question === question);
    const excerpt = label && excerpts.find(p => p.text === label.quote);
    return JSON.stringify(label && excerpt
      ? { supported: true, answer: label.answer + " [" + excerpt.id + "]", citations: [{ id: excerpt.id }] }
      : { supported: false, answer: "", citations: [] });
  } };
  return { provider, calls: () => calls };
}

export async function evaluateGrounding() {
  const { provider, calls } = fixtureProvider();
  const supported = [];
  for (const q of supportedQuestions) {
    const passages = retrieve(calibrationCourse, q.question);
    const correctPage = (p: Passage) => p.material_id === q.materialId && p.page === q.page;
    const retrieved = passages.slice(0, k).some(correctPage);
    const answer = await answerGrounded(provider, q.question, q.language, passages);
    const citation = answer.citations[0];
    const cited = answer.supported && answer.citations.length === 1 && correctPage(citation) &&
      citation.quote === q.quote && answer.answer.includes("[" + citation.id + "]");
    supported.push({ language: q.language, retrieved, cited });
  }

  // Distinguish an unsupported question with related snippets from the zero-evidence short circuit.
  const related = retrieve(calibrationCourse, unsupportedQuestion);
  const beforeUnsupported = calls();
  const unsupported = await answerGrounded(provider, unsupportedQuestion, "en", related);
  const unsupportedAbstained = related.length > 0 && calls() === beforeUnsupported + 1 && abstained(unsupported);

  const otherModuleHasEvidence = retrieve(fieldCourse, fieldQuestion)[0];
  const wrongModule = retrieve(calibrationCourse, fieldQuestion);
  const beforeWrongModule = calls();
  const noAnswer = await answerGrounded(provider, fieldQuestion, "en", wrongModule);
  const wrongModuleIsolated = otherModuleHasEvidence?.material_id === "fixture-aquilaris" &&
    otherModuleHasEvidence.page === 8 && wrongModule.length === 0 && calls() === beforeWrongModule && abstained(noAnswer);

  const total = supported.length, hits = supported.filter(s => s.retrieved).length;
  const correct = supported.filter(s => s.cited).length;
  return {
    suite: "unilens-synthetic-grounding-v1",
    provider: "deterministic scripted fixture; not model quality",
    retriever: "selectPassages (lexical; fixture course filter)",
    counts: { questions: total + 2, supported: total, unsupported: 1, wrongModule: 1, providerCalls: calls() },
    retrieval: { k, hits, total, recallAtK: hits / total },
    sourcePageCitations: { correct, total, rate: correct / total },
    supported, unsupportedAbstained, wrongModuleIsolated,
    passed: total > 0 && hits === total && correct === total && unsupportedAbstained && wrongModuleIsolated,
  };
}

/** Emit one stable JSON record. Do not include completion text, prompts, paths or stack traces on error. */
export async function runGroundingReport(write: (json: string) => void): Promise<number> {
  try {
    const report = await evaluateGrounding();
    write(JSON.stringify(report));
    return report.passed ? 0 : 1;
  } catch {
    write(JSON.stringify({ suite: "unilens-synthetic-grounding-v1", passed: false, error: "fixture-evaluation-failed" }));
    return 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  if (process.argv.length !== 2) {
    console.error("The grounding evaluation uses fixed synthetic fixtures and accepts no arguments.");
    process.exitCode = 2;
  } else process.exitCode = await runGroundingReport(line => console.log(line));
}
