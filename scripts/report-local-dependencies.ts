// Feed the path-free, headerless three-column TSV documented in docs/LOCAL_DEPENDENCY_INVENTORY.md:
// <inventory producer> | node --import tsx scripts/report-local-dependencies.ts
// The only local metadata read is pnpm-lock.yaml in the working directory.
import { createHash } from "node:crypto";
import { open } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

const maxTsv = 1024 * 1024, maxLock = 8 * 1024 * 1024, maxRows = 8192;
const sha = (data: Uint8Array | string) => createHash("sha256").update(data).digest("hex");
// Labels in the documented checkpoint plus standard missing/unlicensed markers.
// A free-text/custom manifest declaration may contain a private path or URL: count it, don't echo it.
const labels = new Set(["MIT", "ISC", "BSD-2-Clause", "BSD-3-Clause", "Apache-2.0", "MPL-2.0", "UNLICENSED", "NOASSERTION"]);
const redacted = "Other declaration (redacted)";
const namePattern = /^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/;
const versionPattern = /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;

export function localDependencyReport(input: Uint8Array, lockfileSha256: string) {
  if (!input.byteLength || input.byteLength > maxTsv || !/^[a-f0-9]{64}$/.test(lockfileSha256)) throw Error("Invalid inventory metadata");
  const text = new TextDecoder("utf-8", { fatal: true }).decode(input).replaceAll("\r\n", "\n").replace(/\n$/, "");
  const rows = text.split("\n");
  if (rows.length > maxRows) throw Error("Inventory row limit exceeded");
  const unique = [...new Set(rows)].sort();
  const groups = new Map<string, Map<string, number>>();
  for (const row of unique) {
    const fields = row.split("\t");
    const [name, version, license] = fields;
    if (fields.length !== 3 || name.length > 214 || !namePattern.test(name) ||
        version.length > 96 || !versionPattern.test(version) || license.length > 2048 || !license.trim() ||
        /[\u0000-\u001f\u007f]/.test(license)) throw Error("Invalid dependency TSV row");
    const label = labels.has(license) ? license : redacted;
    const group = groups.get(label) ?? new Map<string, number>();
    groups.set(label, group);
    const key = name + "\t" + version;
    group.set(key, (group.get(key) ?? 0) + 1);
  }
  return {
    scope: "Supplied local production inventory TSV; manifest license declarations, not license determinations. No package inclusion or provenance verified.",
    lockfileSha256, canonicalTsvSha256: sha(unique.join("\n") + "\n"), distinctTriplets: unique.length,
    licenseGroups: [...groups.keys()].sort().map(declaredLicense => {
      const group = groups.get(declaredLicense)!;
      return { declaredLicense, distinctTriplets: [...group.values()].reduce((a, b) => a + b, 0),
        packages: [...group].map(([key, declarations]) => {
          const [name, version] = key.split("\t");
          return { name, version, declarations };
        }) };
    }),
    releaseGate: "Reconcile exact per-platform package contents, bundled runtimes, assets and notices separately. Not a release SBOM.",
  };
}

async function bounded(input: AsyncIterable<Uint8Array>, limit: number) {
  let total = 0;
  const chunks: Uint8Array[] = [];
  for await (const chunk of input) {
    total += chunk.byteLength;
    if (total > limit) throw Error("Input exceeds byte limit");
    chunks.push(chunk);
  }
  if (!total) throw Error("Empty input");
  return Buffer.concat(chunks, total);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    if (process.argv.length !== 2) throw Error("Unexpected arguments");
    const input = await bounded(process.stdin, maxTsv);
    const handle = await open("pnpm-lock.yaml", "r");
    try {
      const stat = await handle.stat();
      if (!stat.isFile() || stat.size > maxLock) throw Error("Invalid lockfile");
      const lock = await bounded(handle.createReadStream({ autoClose: false }), maxLock);
      console.log(JSON.stringify(localDependencyReport(input, sha(lock)), null, 2));
    } finally { await handle.close(); }
  } catch { console.error("Expected bounded name/version/declared-license TSV on stdin and a local pnpm-lock.yaml."); process.exitCode = 1; }
}
