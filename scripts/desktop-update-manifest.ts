// M33 offline metadata preflight. There is deliberately no source URL, trusted
// key embedded in the envelope, network I/O, installer launch, or disk writes.
import { verify, type KeyObject } from "node:crypto";
import { z } from "zod";
import { assertDesktopArtifactFile, desktopReleaseSchema, selectNewerDesktopArtifact, type DesktopTarget } from "./desktop-artifacts";

const limit = 64 * 1024;
const maxWindowMs = 7 * 24 * 60 * 60 * 1000;
const channel = z.enum(["alpha", "beta", "stable"]);
const metadataSchema = z.strictObject({
  format: z.literal("org.unilens.desktop/update-v1"),
  channel,
  sequence: z.number().int().positive(),
  issued_at: z.iso.datetime({ precision: 3 }),
  expires_at: z.iso.datetime({ precision: 3 }),
  release: desktopReleaseSchema,
});

export interface UpdateContext {
  /** A local trust anchor. Never take this from an update, redirect or download. */
  publicKey: KeyObject;
  channel: z.infer<typeof channel>;
  target: DesktopTarget;
  currentVersion: string;
  /** Trusted local high-water mark scoped to app/channel/target; 0 on first use. */
  highestAcceptedSequence: number;
  nowMs: number;
}

/**
 * Verify the detached Ed25519 signature on the exact bytes supplied. Verify
 * before decoding JSON, then use only fields from that verified payload.
 * A success only authenticates metadata, not any file. The caller must still
 * validate actual installer bytes and manage durable replay state transactionally.
 */
export function preflightDesktopUpdate(metadata: Uint8Array, signature: Uint8Array, context: UpdateContext) {
  if (metadata.byteLength === 0 || metadata.byteLength > limit || signature.byteLength !== 64)
    throw new Error("Invalid update metadata or signature size");
  // Verify and decode the same private copy, even if a caller supplied a shared byte view.
  const signedBytes = Buffer.from(metadata);
  if (context.publicKey.type !== "public" || context.publicKey.asymmetricKeyType !== "ed25519" ||
      !verify(null, signedBytes, context.publicKey, signature))
    throw new Error("Untrusted update metadata signature");
  const parsed = metadataSchema.parse(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(signedBytes)));
  if (parsed.channel !== context.channel) throw new Error("Update channel does not match");
  if (!Number.isSafeInteger(context.highestAcceptedSequence) || context.highestAcceptedSequence < 0 ||
      parsed.sequence <= context.highestAcceptedSequence)
    throw new Error("Update sequence is stale or already accepted");

  const issued = Date.parse(parsed.issued_at), expires = Date.parse(parsed.expires_at);
  if (!Number.isSafeInteger(context.nowMs) || !Number.isFinite(issued) || !Number.isFinite(expires) ||
      expires <= issued || expires - issued > maxWindowMs || issued > context.nowMs || expires <= context.nowMs)
    throw new Error("Update metadata is outside its permitted validity window");

  const artifact = selectNewerDesktopArtifact(parsed.release, context.target, context.currentVersion);
  return { channel: parsed.channel, sequence: parsed.sequence, version: parsed.release.version,
    commit: parsed.release.commit, expiresAt: parsed.expires_at, artifact };
}


/**
 * Verify signed policy first, then read the named candidate from a caller-controlled
 * staging directory. This is a measurement of those bytes, not a trusted file
 * path/handle for a future launch. No replay state is advanced or persisted.
 */
export async function verifyStagedDesktopUpdate(metadata: Uint8Array, signature: Uint8Array,
  context: UpdateContext, file: string) {
  const verified = preflightDesktopUpdate(metadata, signature, context);
  await assertDesktopArtifactFile(file, verified.artifact);
  return verified;
}
