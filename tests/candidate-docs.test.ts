import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Offline documentation consistency only: neither CI status nor artifact authenticity is checked here.
const read = (file: string) => readFileSync(new URL("../" + file, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const evidence = read("docs/CANDIDATE_EVIDENCE.md");
const readme = read("README.md");
const quickstart = read("docs/QUICKSTART.md");
const handoff = read("HANDOFF.md");
const paragraphs = (doc: string) => doc.trim().split(/\n\s*\n/);
const runLink = /\[[^\]]*candidate[^\]]*\]\((https:\/\/github\.com\/peteVo\/unilens\/actions\/runs\/\d+)\)/i;
const artifactsLink = /\[[^\]]+\]\((https:\/\/github\.com\/peteVo\/unilens\/actions\/runs\/\d+)#artifacts\)/gi;

function packages(doc: string) {
  // Read only the SHA-256 table, never figures or historical notes later in the file.
  const table = paragraphs(doc).find(block => /^\|[^\n]+\| SHA-256 \|/.test(block));
  expect(table, "candidate SHA-256 table").toBeDefined();
  const rows = table!.split("\n").slice(2).map(line => {
    const cells = /^\| `([^`]+)` \| `([a-f0-9]{64})` \|/.exec(line);
    expect(cells, "package name and SHA-256: " + line).not.toBeNull();
    return [cells![1], cells![2]];
  });
  expect(rows).toHaveLength(4);
  expect(new Set(rows.map(([name]) => name)).size).toBe(4);
  return rows.sort(([a], [b]) => a.localeCompare(b));
}

function checkGuide(guide: string, checkpoint: string) {
  // Only the opening checkpoint can select a revision/run. A correct link or
  // commit in a historical footer must never excuse a stale download link.
  const selected = paragraphs(checkpoint)[1];
  const sha = /exact commit `([a-f0-9]{40})`/.exec(selected)?.[1];
  const run = runLink.exec(selected)?.[1];
  expect(sha, "full SHA in current evidence").toBeDefined();
  expect(run, "candidate run in current evidence").toBeDefined();
  const intro = paragraphs(guide.split(/^## /m, 1)[0]).find(p => /commit `[a-f0-9]+`/.test(p));
  expect(intro, "current candidate announcement").toBeDefined();
  expect(/commit `([a-f0-9]+)`/.exec(intro!)?.[1]).toBe(sha!.slice(0, 7));
  expect(runLink.exec(intro!)?.[1]).toBe(run);
  const links = [...guide.matchAll(artifactsLink)].map(match => match[1]);
  expect(links.length, "candidate artifact download").toBeGreaterThan(0);
  expect(new Set(links)).toEqual(new Set([run]));
}

describe("unsigned candidate guide consistency", () => {
  it.each([["README", readme], ["Quickstart", quickstart]])("%s points to the selected candidate", (_, guide) => {
    checkGuide(guide, evidence);
  });
  it("keeps the active handoff revision, candidate run and exact checks aligned", () => {
    const active = paragraphs(handoff)[1];
    const expected = paragraphs(evidence)[1];
    expect(/commit `([a-f0-9]{7})`/.exec(active)?.[1]).toBe(/exact commit `([a-f0-9]{7})[a-f0-9]{33}`/.exec(expected)?.[1]);
    expect(runLink.exec(active)?.[1]).toBe(runLink.exec(expected)?.[1]);
    const exactChecks = /\[exact checks\]\((https:\/\/github\.com\/peteVo\/unilens\/actions\/runs\/\d+)\)/.exec(active)?.[1];
    expect(exactChecks).toBeDefined();
    expect(exactChecks).toBe(/\[ordinary Linux and Windows checks\]\((https:\/\/github\.com\/peteVo\/unilens\/actions\/runs\/\d+)\)/.exec(expected)?.[1]);
  });
  it("lists the same four binaries and SHA-256 digests in the README and current evidence", () => {
    // The current evidence table immediately follows the checkpoint paragraph.
    expect(packages(readme)).toEqual(packages(paragraphs(evidence)[2]));
  });
  it("rejects a stale download even with the correct run in the candidate announcement", () => {
    const stale = readme.replace(artifactsLink, (link: string) => link.replace(/\d+#artifacts/, "0#artifacts"));
    expect(stale).not.toBe(readme);
    expect(() => checkGuide(stale, evidence)).toThrow();
  });
});
