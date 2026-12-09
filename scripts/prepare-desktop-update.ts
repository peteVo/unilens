// Offline callable preparation only. No CLI, default profile lookup, installer or transport.
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { importLegacyWorkspace } from "../apps/desktop/legacy-storage";
import type { desktopUpdateReplayStore } from "./desktop-update-replay";

type ReplayStore = ReturnType<typeof desktopUpdateReplayStore>;
type Candidate = {
  metadata: Uint8Array;
  signature: Uint8Array;
  stagedFile: string;
  trust: Parameters<ReplayStore["acceptStaged"]>[2];
};
type Input = {
  consent: boolean;
  backupDirectory: string;
  migrationsDir: string;
  /** Trusted caller must check independent expectations on this disposable recovered copy,
   * not trust the unsigned backup to identify itself. Do not retain the path or open handles. */
  confirmRecoveredCopy: (workspace: string) => Promise<boolean>;
  replay: ReplayStore; // Already initialized, dedicated caller-owned update state, not the workspace.
  candidate: Candidate;
};
type Outcome =
  | { status: "consent-required" | "metadata-not-accepted" | "recovery-not-confirmed" | "candidate-not-accepted"; installAuthorized: false }
  | { status: "prepared" | "already-prepared"; sequence: number; installAuthorized: false };

/**
 * Rehearse a specifically selected recovery point, never open the installed workspace. A success
 * says nothing about backup freshness, installer execution/rollback, or future bytes at any path.
 * Repeating preparation still rehearses recovery and re-verifies signature, policy and actual file.
 */
export async function prepareDesktopUpdate(input: Input): Promise<Outcome> {
  if (input.consent !== true) return { status: "consent-required", installAuthorized: false };
  const { candidate, backupDirectory, migrationsDir, confirmRecoveredCopy, replay } = input;
  const { metadata, signature, stagedFile, trust } = candidate;
  if (!path.isAbsolute(backupDirectory) || !path.isAbsolute(migrationsDir))
    return { status: "recovery-not-confirmed", installAuthorized: false };
  if (!path.isAbsolute(stagedFile) || !(metadata instanceof Uint8Array) || !(signature instanceof Uint8Array) ||
      metadata.byteLength < 1 || metadata.byteLength > 65536 || signature.byteLength !== 64)
    return { status: "candidate-not-accepted", installAuthorized: false };
  const bytes = Buffer.from(metadata), sig = Buffer.from(signature), policy = { ...trust };
  // Reject an ineligible offer before making a disposable copy of any academic records.
  // This is a read-only screen, not an accepted update. Recheck after recovery in acceptStaged.
  try { replay.checkMetadata(bytes, sig, policy); }
  catch { return { status: "metadata-not-accepted", installAuthorized: false }; }
  try {
    const scratch = await mkdtemp(path.join(os.tmpdir(), "unilens-prepare-"));
    try {
      const restored = path.join(scratch, "recovered");
      await importLegacyWorkspace(backupDirectory, restored, { migrationsDir });
      if (await confirmRecoveredCopy(restored) !== true) throw new Error("Unconfirmed recovery point");
    } finally {
      // Close the rehearsal before recording acceptance. A cleanup error is a failed preparation.
      await rm(scratch, { recursive: true, force: true, maxRetries: 3 });
    }
  } catch { return { status: "recovery-not-confirmed", installAuthorized: false }; }

  try {
    const record = await replay.acceptStaged(bytes, sig, policy, stagedFile);
    return { status: record.status === "accepted" ? "prepared" : "already-prepared",
      sequence: record.sequence, installAuthorized: false };
  } catch { return { status: "candidate-not-accepted", installAuthorized: false }; }
}
