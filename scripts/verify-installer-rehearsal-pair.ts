// Offline operator precheck for two local candidates. Do not copy the expected pins
// out of the manifests being checked: the operator must obtain them independently.
import { constants } from "node:fs";
import { lstat, open } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { assertDesktopArtifactFile, desktopReleaseSchema, selectDesktopArtifact, selectNewerDesktopArtifact } from "./desktop-artifacts";

interface CandidateInput {
  manifestFile: string;
  stagedFile: string;
  expectedCommit: string;
  expectedSha256: string;
}

async function readManifest(file: string) {
  // Read only a bounded regular local manifest, not an installer or an input stream.
  if (!(await lstat(file)).isFile()) throw new Error("Expected a regular candidate manifest");
  const handle = await open(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
  try {
    const stat = await handle.stat();
    if (!stat.isFile() || stat.size < 1 || stat.size > 65536) throw new Error("Invalid candidate manifest size");
    const buffer = Buffer.alloc(stat.size + 1);
    let used = 0;
    while (used < buffer.length) {
      const { bytesRead } = await handle.read(buffer, used, buffer.length - used, used);
      if (!bytesRead) break;
      used += bytesRead;
    }
    if (used !== stat.size) throw new Error("Candidate manifest size changed");
    return desktopReleaseSchema.parse(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(buffer.subarray(0, used))));
  } finally { await handle.close(); }
}

export async function verifyInstallerRehearsalPair(target: string, a: CandidateInput, b: CandidateInput) {
  if (target !== "linux-deb-x64" && target !== "windows-nsis-x64") throw new Error("Expected a DEB or NSIS installer target");
  for (const input of [a, b]) {
    if (!/^[a-f0-9]{40}$/.test(input.expectedCommit) || !/^[a-f0-9]{64}$/.test(input.expectedSha256))
      throw new Error("Each candidate requires independent full commit and SHA-256 pins");
  }
  if (a.expectedCommit === b.expectedCommit || a.expectedSha256 === b.expectedSha256)
    throw new Error("Two distinct revisions and staged file digests are required");

  const [first, second] = await Promise.all([readManifest(a.manifestFile), readManifest(b.manifestFile)]);
  const assetA = selectDesktopArtifact(first, target);
  const assetB = selectNewerDesktopArtifact(second, target, first.version);
  if (first.commit !== a.expectedCommit || second.commit !== b.expectedCommit ||
      assetA.sha256 !== a.expectedSha256 || assetB.sha256 !== b.expectedSha256)
    throw new Error("Manifest differs from independently supplied evidence");

  // Handoff is a measurement, not a path or a promise of future byte identity.
  try { await assertDesktopArtifactFile(a.stagedFile, assetA); }
  catch { throw new Error("A staged file does not match its verified name, size and digest"); }
  try { await assertDesktopArtifactFile(b.stagedFile, assetB); }
  catch { throw new Error("B staged file does not match its verified name, size and digest"); }
  return {
    status: "staged-pair-matches-pins", target,
    a: { version: first.version, commit: first.commit, artifact: assetA },
    b: { version: second.version, commit: second.commit, artifact: assetB },
    scope: "Unsigned manifest and staged-byte comparison only; internal package versions, signer trust, install and rollback are not verified.",
  } as const;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const args = process.argv.slice(2);
  if (args.length !== 9) {
    console.error("Usage: node --import tsx scripts/verify-installer-rehearsal-pair.ts TARGET A_MANIFEST A_FILE A_COMMIT A_SHA256 B_MANIFEST B_FILE B_COMMIT B_SHA256");
    process.exitCode = 1;
  } else {
    const at = (i: number) => ({ manifestFile: args[i], stagedFile: args[i+1], expectedCommit: args[i+2], expectedSha256: args[i+3] });
    try { console.log(JSON.stringify(await verifyInstallerRehearsalPair(args[0], at(1), at(5)), null, 2)); }
    catch { console.error("Rehearsal pair did not pass. Check target, increasing versions, independent pins and both staged files."); process.exitCode = 1; }
  }
}
