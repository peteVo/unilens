import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { expect, test } from "vitest";
import { verifyDesktopInstaller } from "../scripts/desktop-artifacts";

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
