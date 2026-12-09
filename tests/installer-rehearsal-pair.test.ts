import { createHash } from "node:crypto";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { verifyInstallerRehearsalPair as check } from "../scripts/verify-installer-rehearsal-pair";

const deb = "linux-deb-x64", nsis = "windows-nsis-x64";
let root: string;
beforeEach(async () => { root = await mkdtemp(path.join(os.tmpdir(), "unilens-pair-")); });
afterEach(async () => { await rm(root, { recursive: true, force: true }); });

async function stage(id: "a" | "b", version: string, target: typeof deb | typeof nsis = deb) {
  const dir = path.join(root, id);
  await mkdir(dir);
  const filename = target === deb ? `unilens-desktop_${version}_amd64.deb` : `UniLens-${version}-windows-x64-setup.exe`;
  const content = Buffer.from(`inert synthetic bytes ${id}`);
  const sha256 = createHash("sha256").update(content).digest("hex"), commit = id.repeat(40);
  const manifest = { application: "org.unilens.desktop", version, commit,
    artifacts: [{ target, filename, bytes: content.length, sha256 }] };
  const manifestFile = path.join(dir, "desktop-candidate.json"), stagedFile = path.join(dir, filename);
  await writeFile(manifestFile, JSON.stringify(manifest));
  await writeFile(stagedFile, content);
  return { manifest, input: { manifestFile, stagedFile, expectedSha256: sha256, expectedCommit: commit } };
}

test.each([deb, nsis] as const)("checks two staged %s files against distinct evidence, without returning paths", async target => {
  const a = await stage("a", "0.2.9", target), b = await stage("b", "0.2.10", target);
  const result = await check(target, a.input, b.input);
  expect(result).toMatchObject({ status: "staged-pair-matches-pins", target,
    a: { version: "0.2.9", commit: a.input.expectedCommit, artifact: a.manifest.artifacts[0] },
    b: { version: "0.2.10", commit: b.input.expectedCommit, artifact: b.manifest.artifacts[0] } });
  expect(JSON.stringify(result)).not.toContain(root);
});

test.each(["0.2.0", "0.1.9"])("different commit with equal or older B (%s) cannot represent an upgrade", async version => {
  const a = await stage("a", "0.2.0"), b = await stage("b", version);
  await expect(check(deb, a.input, b.input)).rejects.toThrow("not newer");
});

test("rejects missing/wrong target, mismatched independent pins and repeated evidence", async () => {
  const a = await stage("a", "0.2.0"), b = await stage("b", "0.2.1");
  await expect(check("linux-appimage-x64", a.input, b.input)).rejects.toThrow("DEB or NSIS");
  await expect(check(nsis, a.input, b.input)).rejects.toThrow("matching installer");
  await expect(check(deb, { ...a.input, expectedCommit: "aabb" }, b.input)).rejects.toThrow("full commit");
  await expect(check(deb, { ...a.input, expectedCommit: "c".repeat(40) }, b.input)).rejects.toThrow("evidence");
  await expect(check(deb, a.input, { ...b.input, expectedSha256: "c".repeat(64) })).rejects.toThrow("evidence");
  await expect(check(deb, a.input, { ...b.input, expectedCommit: a.input.expectedCommit })).rejects.toThrow("distinct");
  await expect(check(deb, a.input, { ...b.input, expectedSha256: a.input.expectedSha256 })).rejects.toThrow("distinct");
});

test("checks actual size, canonical basename and SHA on both files despite matching metadata", async () => {
  const a = await stage("a", "0.2.0"), b = await stage("b", "0.2.1");
  await expect(check(deb, { ...a.input, stagedFile: b.input.stagedFile }, b.input)).rejects.toThrow("A staged file");
  await writeFile(b.input.stagedFile, Buffer.alloc(b.manifest.artifacts[0].bytes)); // same size, changed bytes
  await expect(check(deb, a.input, b.input)).rejects.toThrow("B staged file");
  await writeFile(a.input.stagedFile, "short");
  await expect(check(deb, a.input, b.input)).rejects.toThrow("A staged file");
});

test("rejects ambiguous manifest target and an oversized manifest before hashing files", async () => {
  const a = await stage("a", "0.0.0"), b = await stage("b", "0.0.1");
  await expect(check(deb, a.input, b.input)).resolves.toMatchObject({ a: { version: "0.0.0" } });
  await writeFile(b.input.manifestFile, JSON.stringify({ ...b.manifest, artifacts: [...b.manifest.artifacts, ...b.manifest.artifacts] }));
  await expect(check(deb, a.input, b.input)).rejects.toThrow("inconsistent");
  await writeFile(a.input.manifestFile, Buffer.alloc(65537));
  await expect(check(deb, a.input, b.input)).rejects.toThrow("manifest size");
});
