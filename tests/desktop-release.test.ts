import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { expect, test } from "vitest";
import { mergeDesktopCandidateManifests, recordDesktopCandidateTargets, verifyDesktopInstaller } from "../scripts/desktop-artifacts";

test("verifies signed installer metadata and rejects tampering, wrong targets and rollback", async () => {
  const scratch = await mkdtemp(path.join(os.tmpdir(), "unilens-release-trust-"));
  try {
    const { publicKey, privateKey } = generateKeyPairSync("ed25519");
    const filename = "UniLens-0.2.0-windows-x64-setup.exe";
    const file = path.join(scratch, filename);
    const installer = Buffer.from("synthetic installer bytes");
    await writeFile(file, installer);
    const metadata = Buffer.from(JSON.stringify({
      application: "org.unilens.desktop", version: "0.2.0", commit: "a".repeat(40),
      artifacts: [{ target: "windows-nsis-x64", filename, bytes: installer.length,
        sha256: createHash("sha256").update(installer).digest("hex") }],
    }));
    const input = {
      metadata, signature: sign(null, metadata, privateKey), publicKey: publicKey.export({ type: "spki", format: "pem" }).toString(),
      target: "windows-nsis-x64" as const, file, currentVersion: "0.1.0",
    };
    await expect(verifyDesktopInstaller(input)).resolves.toMatchObject({ version: "0.2.0" });
    await expect(verifyDesktopInstaller({ ...input, currentVersion: "0.2.1" })).rejects.toThrow("not newer");
    await expect(verifyDesktopInstaller({ ...input, target: "linux-appimage-x64" })).rejects.toThrow("matching installer");
    const altered = Buffer.from(metadata.toString().replace("0.2.0", "0.3.0"));
    await expect(verifyDesktopInstaller({ ...input, metadata: altered })).rejects.toThrow("signature is invalid");
    await expect(verifyDesktopInstaller({ ...input, signature: Buffer.alloc(64) })).rejects.toThrow("signature is invalid");
    const changed = Buffer.from(installer);
    changed[0] ^= 1;
    await writeFile(file, changed);
    await expect(verifyDesktopInstaller(input)).rejects.toThrow("SHA-256");
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
});

test("records per-OS candidate targets and merges all four targets while rejecting mismatches", async () => {
  const scratch = await mkdtemp(path.join(os.tmpdir(), "unilens-candidate-merge-"));
  try {
    const commit = "b".repeat(40);
    const version = "0.2.0";
    const files = [
      "UniLens-0.2.0.AppImage",
      "unilens-desktop_0.2.0_amd64.deb",
      "UniLens-0.2.0-windows-x64-setup.exe",
      "UniLens-0.2.0-windows-x64-portable.exe",
    ];
    for (const name of files) {
      await writeFile(path.join(scratch, name), `fixture:${name}`);
    }
    await recordDesktopCandidateTargets(
      scratch,
      version,
      commit,
      ["linux-appimage-x64", "linux-deb-x64"],
      { manifestName: "desktop-candidate-linux.json", checksumName: "SHA256SUMS-linux" },
    );
    await recordDesktopCandidateTargets(
      scratch,
      version,
      commit,
      ["windows-nsis-x64", "windows-portable-x64"],
      { manifestName: "desktop-candidate-windows.json", checksumName: "SHA256SUMS-windows" },
    );

    const mergedDir = path.join(scratch, "merged");
    await import("node:fs/promises").then(({ mkdir }) => mkdir(mergedDir, { recursive: true }));
    const merged = await mergeDesktopCandidateManifests(
      [path.join(scratch, "desktop-candidate-windows.json"), path.join(scratch, "desktop-candidate-linux.json")],
      mergedDir,
      commit,
    );
    expect(merged.artifacts.map((a) => a.target)).toEqual([
      "linux-appimage-x64",
      "linux-deb-x64",
      "windows-nsis-x64",
      "windows-portable-x64",
    ]);
    const sums = await import("node:fs/promises").then(({ readFile }) => readFile(path.join(mergedDir, "SHA256SUMS"), "utf8"));
    expect(sums.trim().split("\n")).toHaveLength(4);

    await expect(
      mergeDesktopCandidateManifests(
        [path.join(scratch, "desktop-candidate-linux.json")],
        mergedDir,
        "c".repeat(40),
      ),
    ).rejects.toThrow("commit mismatch");

    await expect(
      mergeDesktopCandidateManifests(
        [path.join(scratch, "desktop-candidate-linux.json"), path.join(scratch, "desktop-candidate-linux.json")],
        mergedDir,
        commit,
      ),
    ).rejects.toThrow("Duplicate candidate target");

    const wrongVersionPath = path.join(scratch, "wrong-version.json");
    await writeFile(wrongVersionPath, JSON.stringify({
      application: "org.unilens.desktop",
      version: "0.9.0",
      commit,
      artifacts: [{
        target: "windows-nsis-x64",
        filename: "UniLens-0.9.0-windows-x64-setup.exe",
        bytes: 10,
        sha256: "0".repeat(64),
      }],
    }));
    await expect(
      mergeDesktopCandidateManifests([path.join(scratch, "desktop-candidate-linux.json"), wrongVersionPath], mergedDir, commit),
    ).rejects.toThrow("version mismatch");

    const wrongFilenamePath = path.join(scratch, "wrong-filename.json");
    await writeFile(wrongFilenamePath, JSON.stringify({
      application: "org.unilens.desktop",
      version,
      commit,
      artifacts: [{
        target: "windows-nsis-x64",
        filename: "../evil.exe",
        bytes: 10,
        sha256: "0".repeat(64),
      }],
    }));
    await expect(
      mergeDesktopCandidateManifests([wrongFilenamePath], mergedDir, commit),
    ).rejects.toThrow("filename mismatch");

    await expect(
      recordDesktopCandidateTargets(scratch, version, commit, ["linux-appimage-x64", "linux-appimage-x64"]),
    ).rejects.toThrow("non-empty and unique");
    await expect(
      recordDesktopCandidateTargets(scratch, version, commit, ["linux-appimage-x64"], { manifestName: "../escape.json" }),
    ).rejects.toThrow("Invalid output filename");
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
});
