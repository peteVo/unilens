import { createHash, createPublicKey, verify } from "node:crypto";
import { constants } from "node:fs";
import { open } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { z } from "zod";
import { assertDesktopArtifactFile, desktopReleaseSchema, selectDesktopArtifact } from "./desktop-artifacts.js";

const limit = 64 * 1024;
const beta = z.strictObject({
  purpose: z.literal("unilens-beta-first-install-v1"),
  release: desktopReleaseSchema,
});

export async function verifyBetaInstallers(input: {
  manifest: Buffer; signature: Buffer; publicKey: Buffer;
  expectedKeySha256: string; expectedManifestSha256: string; expectedRevision: string; deb: string; nsis: string;
}) {
  if (!input.manifest.length || input.manifest.length > limit || input.signature.length !== 64 ||
      !input.publicKey.length || input.publicKey.length > 1024)
    throw new Error("Invalid beta verification input size");
  const key = createPublicKey({ key: input.publicKey, format: "der", type: "spki" });
  const spki = key.export({ format: "der", type: "spki" });
  if (key.asymmetricKeyType !== "ed25519" || !input.publicKey.equals(spki as Buffer) ||
      createHash("sha256").update(spki).digest("hex") !== input.expectedKeySha256)
    throw new Error("Beta public key is not the pinned Ed25519 SPKI key");
  if (!verify(null, input.manifest, key, input.signature)) throw new Error("Invalid beta manifest signature");
  if (createHash("sha256").update(input.manifest).digest("hex") !== input.expectedManifestSha256)
    throw new Error("Beta manifest does not match the pinned candidate manifest");
  const parsed = JSON.parse(new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(input.manifest));
  // Fix one unambiguous representation. Reserialization rejects duplicate keys
  // (even in a correctly signed file), alternate escapes and extra whitespace.
  if (!input.manifest.equals(Buffer.from(JSON.stringify(parsed))))
    throw new Error("Beta manifest must use compact UTF-8 JSON with unique keys");
  const { release } = beta.parse(parsed);
  if (release.commit !== input.expectedRevision) throw new Error("Beta revision does not match the pinned commit");
  if (release.artifacts.length !== 2) throw new Error("Beta requires exactly two artifacts");
  const deb = selectDesktopArtifact(release, "linux-deb-x64");
  const nsis = selectDesktopArtifact(release, "windows-nsis-x64");
  await assertDesktopArtifactFile(input.deb, deb);
  await assertDesktopArtifactFile(input.nsis, nsis);
  return { version: release.version, commit: release.commit, verified: [deb, nsis],
    publicationAuthorized: false };
}

async function bounded(file: string, maximum: number) {
  const handle = await open(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
  try {
    const stat = await handle.stat();
    if (!stat.isFile() || stat.size > maximum) throw new Error("Invalid beta input file");
    const buffer = Buffer.alloc(maximum + 1);
    let offset = 0;
    while (offset < buffer.length) {
      const { bytesRead } = await handle.read(buffer, offset, buffer.length - offset, offset);
      if (!bytesRead) break;
      offset += bytesRead;
    }
    if (offset > maximum) throw new Error("Beta input file exceeds limit");
    return buffer.subarray(0, offset);
  } finally { await handle.close(); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const [manifest, signature, key, expectedKeySha256, expectedManifestSha256, expectedRevision, deb, nsis] = process.argv.slice(2);
    if (process.argv.length !== 10) throw new Error("Usage: verify-beta-installers.ts MANIFEST RAW_SIGNATURE SPKI_DER TRUSTED_SPKI_SHA256 EXPECTED_MANIFEST_SHA256 EXPECTED_COMMIT DEB NSIS");
    const result = await verifyBetaInstallers({
      manifest: await bounded(manifest, limit), signature: await bounded(signature, 64),
      publicKey: await bounded(key, 1024), expectedKeySha256, expectedManifestSha256, expectedRevision, deb, nsis,
    });
    console.log(JSON.stringify(result, null, 2));
  } catch (error) {
    console.error("Beta verification refused:", error instanceof Error ? error.message : "unknown failure");
    process.exitCode = 1;
  }
}
