import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { verifyBetaInstallers } from "./verify-beta-installers.js";

test("offline beta verification accepts only exact signed descriptors and bytes", async () => {
  const directory = await mkdtemp(join(tmpdir(), "unilens-beta-verify-"));
  try {
    const key = generateKeyPairSync("ed25519");
    const publicKey = key.publicKey.export({ type: "spki", format: "der" });
    const sha = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
    const payload = Buffer.from("synthetic bytes");
    const release = {
      application: "org.unilens.desktop", version: "0.2.0", commit: "a".repeat(40),
      artifacts: [
        { target: "linux-deb-x64", filename: "unilens-desktop_0.2.0_amd64.deb" },
        { target: "windows-nsis-x64", filename: "UniLens-0.2.0-windows-x64-setup.exe" },
      ].map(row => ({ ...row, bytes: payload.length, sha256: sha(payload) })),
    };
    const deb = join(directory, release.artifacts[0].filename);
    const nsis = join(directory, release.artifacts[1].filename);
    await writeFile(deb, payload);
    await writeFile(nsis, payload);
    const signed = (raw = JSON.stringify({ purpose: "unilens-beta-first-install-v1", release })) => {
      const manifest = Buffer.from(raw);
      return { manifest, signature: sign(null, manifest, key.privateKey), expectedManifestSha256: sha(manifest) };
    };
    const input = {
      ...signed(), publicKey, expectedKeySha256: sha(publicKey), expectedRevision: release.commit, deb, nsis,
    };
    assert.equal((await verifyBetaInstallers(input)).publicationAuthorized, false);
    await assert.rejects(verifyBetaInstallers({ ...input, expectedKeySha256: "0".repeat(64) }), /pinned/);
    await assert.rejects(verifyBetaInstallers({ ...input, expectedRevision: "0".repeat(40) }), /revision/);
    await assert.rejects(verifyBetaInstallers({ ...input, manifest: Buffer.concat([input.manifest, Buffer.from(" ")]) }), /signature/);
    await assert.rejects(verifyBetaInstallers({ ...input, expectedManifestSha256: "0".repeat(64) }), /pinned candidate/);
    const duplicate = input.manifest.toString().replace('"purpose":', '"purpose":"unilens-beta-first-install-v1","purpose":');
    await assert.rejects(verifyBetaInstallers({ ...input, ...signed(duplicate) }), /unique keys/);
    const original = release.artifacts[1];
    release.artifacts[1] = release.artifacts[0];
    await assert.rejects(verifyBetaInstallers({ ...input, ...signed() }), /inconsistent/);
    release.artifacts[1] = original;
    release.artifacts.push(original);
    await assert.rejects(verifyBetaInstallers({ ...input, ...signed() }), /exactly two/);
    await writeFile(nsis, Buffer.alloc(payload.length));
    await assert.rejects(verifyBetaInstallers(input), /SHA-256/);
  } finally { await rm(directory, { force: true, recursive: true }); }
});
