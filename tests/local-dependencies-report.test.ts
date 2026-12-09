import { createHash } from "node:crypto";
import { expect, it } from "vitest";
import { localDependencyReport } from "../scripts/report-local-dependencies";

const digest = "a".repeat(64);
const report = (rows: string[], lock = digest) => localDependencyReport(Buffer.from(rows.join("\n")), lock);
it("groups exact declarations, deduplicates triplets, retains unknowns and omits free-text metadata", () => {
  const rows = ["@scope/pkg\t1.2.3\tMIT", "helper\t0.4.0-rc.1\tNOASSERTION", "helpers\t2.0.0\tISC",
    "misc\t1.0.0\tSEE LICENSE IN /fixture/not-for-output", "misc\t1.0.0\tfixture credential not-for-output"];
  const output = report([...rows.reverse(), rows[0], ""]);
  expect(localDependencyReport(Buffer.from(rows.join("\r\n")), digest)).toEqual(output);
  expect(output.lockfileSha256).toBe(digest);
  expect(output.canonicalTsvSha256).toBe(createHash("sha256").update([...rows].sort().join("\n") + "\n").digest("hex"));
  expect(output.distinctTriplets).toBe(5);
  expect(output.licenseGroups.map(g => g.declaredLicense)).toEqual(["ISC", "MIT", "NOASSERTION", "Other declaration (redacted)"]);
  expect(output.licenseGroups[3]).toMatchObject({ distinctTriplets: 2, packages: [{ name: "misc", version: "1.0.0", declarations: 2 }] });
  expect(JSON.stringify(output)).not.toContain("not-for-output");
  expect(output.releaseGate).toContain("Not a release SBOM");
});
it("fails closed on malformed, path-like or excessive inputs without echoing the line", () => {
  for (const bad of [[], ["/fixture/not-for-output\t1.0.0\tMIT"], ["pkg\tfile:/not-for-output\tMIT"],
    ["pkg\t1.0.0\tMIT\textra"], ["pkg\t1.0.0\t"], ["header\tversion\tlicense"], ["pkg\t1.0.0\tbad\0label"],
    Array(8193).fill("a\t1.0.0\tMIT")]) {
    expect(() => report(bad)).toThrow(/Invalid|limit/);
  }
  expect(() => report(["a\t1.0.0\tMIT"], "invalid")).toThrow();
  expect(() => localDependencyReport(Buffer.alloc(1024 * 1024 + 1), digest)).toThrow();
  expect(() => localDependencyReport(Buffer.from([0xff]), digest)).toThrow();
});
