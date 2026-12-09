import { createHash, createPublicKey, verify } from "node:crypto";
import { constants, type BigIntStats } from "node:fs";
import { lstat, open, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { z } from "zod";

const targets = ["linux-appimage-x64", "linux-deb-x64", "windows-nsis-x64", "windows-portable-x64"] as const;
type Target = (typeof targets)[number];
const windowsTarget = z.enum(["windows-nsis-x64", "windows-portable-x64"]);
const versionInput = z.string().regex(/^(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})$/);
const byteLimit = 1024 ** 3;
const metadataLimit = 64 * 1024;
const asset = z.strictObject({
  target: z.enum(targets),
  filename: z.string().min(1).max(100),
  bytes: z.number().safe().min(1).max(byteLimit),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
});
const release = z.strictObject({
  application: z.literal("org.unilens.desktop"),
  version: versionInput,
  commit: z.string().regex(/^[0-9a-f]{40}$/),
  artifacts: z.array(asset).min(1).max(targets.length),
});

type DesktopRelease = z.infer<typeof release>;

function artifactName(target: Target, version: string) {
  switch (target) {
    case "linux-appimage-x64": return `UniLens-${version}.AppImage`;
    case "linux-deb-x64": return `unilens-desktop_${version}_amd64.deb`;
    case "windows-nsis-x64": return `UniLens-${version}-windows-x64-setup.exe`;
    case "windows-portable-x64": return `UniLens-${version}-windows-x64-portable.exe`;
  }
}

function sameRegularEntry(a: BigIntStats, b: BigIntStats) {
  return a.isFile() && b.isFile() && a.dev === b.dev && a.ino === b.ino &&
    a.size === b.size && a.mtimeNs === b.mtimeNs && a.ctimeNs === b.ctimeNs;
}

async function measureArtifact(file: string, expected?: number) {
  // lstat also rejects a final-component symlink on platforms lacking O_NOFOLLOW.
  const before = await lstat(file, { bigint: true });
  if (!before.isFile()) throw new Error("Installer must be a regular file, not a link");
  const handle = await open(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
  try {
    const entry = await handle.stat({ bigint: true });
    if (!sameRegularEntry(before, entry)) throw new Error("Installer changed before it was read");
    if (entry.size < 1n || entry.size > BigInt(byteLimit) ||
        (expected !== undefined && entry.size !== BigInt(expected)))
      throw new Error("Installer size is outside the verified range");
    const bytes = Number(entry.size);
    const hash = createHash("sha256");
    let read = 0;
    for await (const chunk of handle.createReadStream({ autoClose: false, end: bytes })) {
      read += chunk.length;
      if (read > bytes) throw new Error("Installer changed while it was read");
      hash.update(chunk);
    }
    if (read !== bytes || !sameRegularEntry(entry, await handle.stat({ bigint: true })) ||
        !sameRegularEntry(entry, await lstat(file, { bigint: true })))
      throw new Error("Installer changed while it was read");
    return { bytes, sha256: hash.digest("hex") };
  } finally {
    await handle.close();
  }
}

/** Internal building block for a descriptor selected from already-authenticated release data. */
export async function assertDesktopArtifactFile(file: string, selected: z.infer<typeof asset>) {
  if (path.basename(file) !== selected.filename) throw new Error("No matching installer for this target");
  const actual = await measureArtifact(file, selected.bytes);
  if (actual.sha256 !== selected.sha256) throw new Error("Installer SHA-256 does not match the signed release");
}

function newerVersion(candidate: string, current: string) {
  const left = candidate.split(".").map(Number);
  const right = versionInput.parse(current).split(".").map(Number);
  const difference = left.findIndex((value, index) => value !== right[index]);
  return difference !== -1 && left[difference] > right[difference];
}

// Candidate recording/merging is unchanged. Signed update formats may share the
// same artifact naming, version and digest descriptors without sharing signatures.
export { release as desktopReleaseSchema, type Target as DesktopTarget };

export function selectNewerDesktopArtifact(parsed: DesktopRelease, target: Target, currentVersion: string) {
  if (!newerVersion(parsed.version, currentVersion)) throw new Error("The update version is not newer");
  return selectDesktopArtifact(parsed, target);
}

export function selectDesktopArtifact(parsed: DesktopRelease, target: Target) {
  const seen = new Set<Target>();
  for (const artifact of parsed.artifacts) {
    if (seen.has(artifact.target) || artifact.filename !== artifactName(artifact.target, parsed.version))
      throw new Error("Update artifact metadata is inconsistent");
    seen.add(artifact.target);
  }
  const selected = parsed.artifacts.find((artifact) => artifact.target === target);
  if (!selected) throw new Error("No matching installer for this target");
  return selected;
}

export async function verifyDesktopInstaller({ metadata, signature, publicKey, target, file, currentVersion }: {
  metadata: Buffer;
  signature: Buffer;
  publicKey: string;
  target: Target;
  file: string;
  currentVersion: string;
}) {
  if (metadata.length > metadataLimit || signature.length !== 64)
    throw new Error("Update metadata or signature size is invalid");
  const trusted = createPublicKey(publicKey);
  if (trusted.asymmetricKeyType !== "ed25519" || !verify(null, metadata, trusted, signature))
    throw new Error("Update metadata signature is invalid");
  const parsed = release.parse(JSON.parse(metadata.toString("utf8")));
  const selected = selectNewerDesktopArtifact(parsed, target, currentVersion);
  await assertDesktopArtifactFile(file, selected);
  return { version: parsed.version, commit: parsed.commit, artifact: selected };
}

function safeFilename(name: string) {
  if (!name || name === "." || name === ".." || path.basename(name) !== name || name.includes("/") || name.includes("\\"))
    throw new Error(`Invalid output filename: ${name}`);
  return name;
}

async function readBoundedManifest(file: string) {
  const handle = await open(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  try {
    const entry = await handle.stat();
    if (!entry.isFile() || entry.size < 1 || entry.size > metadataLimit)
      throw new Error("Candidate manifest file is unavailable or exceeds size limit");
    const raw = await handle.readFile({ encoding: "utf8" });
    return release.parse(JSON.parse(raw));
  } finally {
    await handle.close();
  }
}

export async function recordDesktopCandidateTargets(
  directory: string,
  version: string,
  commit: string,
  selectedTargets: readonly Target[],
  {
    manifestName = "desktop-candidate.json",
    checksumName = "SHA256SUMS",
  }: { manifestName?: string; checksumName?: string } = {},
) {
  versionInput.parse(version);
  const validated = z.array(z.enum(targets)).min(1).parse(selectedTargets);
  if (new Set(validated).size !== validated.length)
    throw new Error("Selected targets must be non-empty and unique");
  const outManifest = safeFilename(manifestName);
  const outChecksums = safeFilename(checksumName);
  const ordered = targets.filter((t) => validated.includes(t));
  const artifacts = await Promise.all(ordered.map(async (target) => {
    const filename = artifactName(target, version);
    return { target, filename, ...await measureArtifact(path.join(directory, filename)) };
  }));
  const metadata: DesktopRelease = release.parse({ application: "org.unilens.desktop", version, commit, artifacts });
  await writeFile(path.join(directory, outManifest), JSON.stringify(metadata, null, 2) + "\n");
  await writeFile(path.join(directory, outChecksums), artifacts.map(({ filename, sha256 }) => `${sha256}  ${filename}\n`).join(""));
  return metadata;
}

export async function recordDesktopCandidates(directory: string, version: string, commit: string, windows: z.infer<typeof windowsTarget>) {
  return recordDesktopCandidateTargets(directory, version, commit, ["linux-appimage-x64", "linux-deb-x64", windowsTarget.parse(windows)]);
}

export async function mergeDesktopCandidateManifests(
  manifestFiles: readonly string[],
  outputDir: string,
  expectedCommit: string,
) {
  if (!manifestFiles.length) throw new Error("At least one candidate manifest is required");
  const parsed = await Promise.all(manifestFiles.map(readBoundedManifest));
  const version = parsed[0].version;
  const seen = new Set<Target>();
  const combined: z.infer<typeof asset>[] = [];
  for (const item of parsed) {
    if (item.commit !== expectedCommit)
      throw new Error(`Candidate manifest commit mismatch: expected ${expectedCommit}, got ${item.commit}`);
    if (item.version !== version)
      throw new Error(`Candidate manifest version mismatch: expected ${version}, got ${item.version}`);
    for (const entry of item.artifacts) {
      if (entry.filename !== artifactName(entry.target, item.version))
        throw new Error(`Candidate manifest filename mismatch for ${entry.target}: ${entry.filename}`);
      if (seen.has(entry.target))
        throw new Error(`Duplicate candidate target: ${entry.target}`);
      seen.add(entry.target);
      combined.push(entry);
    }
  }
  combined.sort((a, b) => targets.indexOf(a.target) - targets.indexOf(b.target));
  const metadata: DesktopRelease = release.parse({
    application: "org.unilens.desktop",
    version,
    commit: expectedCommit,
    artifacts: combined,
  });
  await writeFile(path.join(outputDir, "desktop-candidate.json"), JSON.stringify(metadata, null, 2) + "\n");
  await writeFile(path.join(outputDir, "SHA256SUMS"), combined.map(({ filename, sha256 }) => `${sha256}  ${filename}\n`).join(""));
  return metadata;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const args = process.argv.slice(2);
  if (args[0] === "--merge") {
    const [, outputDir, expectedCommit, ...manifestFiles] = args;
    if (!outputDir || !expectedCommit || !manifestFiles.length)
      throw new Error("Usage: --merge <outputDir> <expectedCommit> <manifest1> [...]");
    await mergeDesktopCandidateManifests(manifestFiles, path.resolve(outputDir), expectedCommit);
    console.log("Merged desktop candidate manifests and SHA256SUMS.");
  } else {
    const desktop = fileURLToPath(new URL("../apps/desktop/", import.meta.url));
    const directory = path.resolve(args[0] ?? path.join(desktop, "release"));
    const commit = args[1];
    const targetArg = args[2];
    let manifestName = "desktop-candidate.json";
    let checksumName = "SHA256SUMS";
    for (let i = 3; i < args.length; i += 2) {
      if (args[i] === "--manifest" && args[i + 1]) manifestName = args[i + 1];
      else if (args[i] === "--checksums" && args[i + 1]) checksumName = args[i + 1];
      else throw new Error(`Unknown CLI argument: ${args[i]}`);
    }
    const { version } = JSON.parse(await readFile(path.join(desktop, "package.json"), "utf8"));
    const targetSchema = z.enum(targets);
    if (targetArg && targetArg.includes(",")) {
      const selected = targetArg.split(",").map((t) => targetSchema.parse(t.trim()));
      await recordDesktopCandidateTargets(directory, version, commit, selected, { manifestName, checksumName });
    } else if (targetArg && (targetArg === "linux-appimage-x64" || targetArg === "linux-deb-x64")) {
      await recordDesktopCandidateTargets(directory, version, commit, [targetArg], { manifestName, checksumName });
    } else {
      const windows = windowsTarget.parse(targetArg);
      await recordDesktopCandidateTargets(directory, version, commit, ["linux-appimage-x64", "linux-deb-x64", windows], {
        manifestName,
        checksumName,
      });
    }
    console.log("Recorded unsigned desktop candidate checksums.");
  }
}
