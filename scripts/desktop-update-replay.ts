// Offline M33 groundwork. Give this helper a dedicated, caller-owned state database,
// not an academic workspace. It does not open a database by path or install updates.
import { createHash } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { z } from "zod";
import { desktopReleaseSchema } from "./desktop-artifacts";
import { preflightDesktopUpdate, verifyStagedDesktopUpdate, type UpdateContext } from "./desktop-update-manifest";

const app = "org.unilens.desktop";
const scope = z.object({ channel: z.enum(["alpha", "beta", "stable"]), target: desktopReleaseSchema.shape.artifacts.element.shape.target });
const state = z.object({ sequence: z.int().positive(), digest: z.string().regex(/^[0-9a-f]{64}$/) });
type Caller = Omit<UpdateContext, "highestAcceptedSequence" | "nowMs"> & { now: () => number };

export function desktopUpdateReplayStore(db: DatabaseSync) {
  function requireOwnTransaction() {
    if (db.isTransaction) throw new Error("Update replay state needs its own transaction");
  }
  requireOwnTransaction();
  db.exec(`CREATE TABLE IF NOT EXISTS desktop_update_replay_v1 (
    app TEXT NOT NULL CHECK (app='org.unilens.desktop'), channel TEXT NOT NULL, target TEXT NOT NULL,
    sequence INTEGER NOT NULL CHECK (sequence BETWEEN 1 AND 9007199254740991),
    digest TEXT NOT NULL CHECK (length(digest)=64), PRIMARY KEY(app,channel,target)
  ) STRICT, WITHOUT ROWID`);
  const select = db.prepare("SELECT sequence,digest FROM desktop_update_replay_v1 WHERE app=? AND channel=? AND target=?");
  const save = db.prepare(`INSERT INTO desktop_update_replay_v1(app,channel,target,sequence,digest) VALUES (?,?,?,?,?)
    ON CONFLICT(app,channel,target) DO UPDATE SET sequence=excluded.sequence,digest=excluded.digest`);
  function read(channel: UpdateContext["channel"], target: UpdateContext["target"]) {
    scope.parse({ channel, target });
    const row = select.get(app, channel, target);
    return row === undefined ? null : state.parse(row);
  }

  function candidateContext(bytes: Uint8Array, caller: Caller) {
    requireOwnTransaction();
    const { publicKey, target, channel, currentVersion, now } = caller;
    const digest = createHash("sha256").update(bytes).digest("hex");
    const previous = read(channel, target);
    // Strict except for an exact retry of previously accepted signed bytes.
    const floor = previous ? previous.sequence - Number(previous.digest === digest) : 0;
    return { digest, context: { publicKey, target, channel, currentVersion, highestAcceptedSequence: floor, nowMs: now() } };
  }

  return {
    read,
    /** No state transition, file read or recovery. A preview is never acceptance. */
    checkMetadata(metadata: Uint8Array, signature: Uint8Array, caller: Caller) {
      if (!metadata.byteLength || metadata.byteLength > 65536 || signature.byteLength !== 64)
        throw new Error("Invalid update metadata or signature size");
      const bytes = Buffer.from(metadata);
      return preflightDesktopUpdate(bytes, Buffer.from(signature), candidateContext(bytes, caller).context);
    },
    /**
     * Explicit acceptance transition; do not call merely because metadata was seen.
     * Save only AFTER the existing verifier authenticates policy and measures staged bytes.
     * An exact retry is acknowledged, not a new acceptance or an authorization to launch.
     * Replacing/deleting the entire local state DB can roll back this history; it is not
     * an external monotonic counter, installed-version ledger, or durable file handle.
     */
    async acceptStaged(metadata: Uint8Array, signature: Uint8Array, caller: Caller, file: string) {
      requireOwnTransaction();
      if (!metadata.byteLength || metadata.byteLength > 65536 || signature.byteLength !== 64)
        throw new Error("Invalid update metadata or signature size");
      const bytes = Buffer.from(metadata), sig = Buffer.from(signature);
      const { digest, context } = candidateContext(bytes, caller);
      const { channel, target } = context;
      const { now } = caller;
      const verified = await verifyStagedDesktopUpdate(bytes, sig, context, file);

      requireOwnTransaction();
      db.exec("BEGIN IMMEDIATE");
      try {
        const latest = read(channel, target);
        const retry = latest?.sequence === verified.sequence && latest.digest === digest;
        // Recheck the latest state under the write lock and freshness after the file read.
        preflightDesktopUpdate(bytes, sig, { ...context, nowMs: now(),
          highestAcceptedSequence: latest ? latest.sequence - Number(retry) : 0 });
        if (!retry) {
          save.run(app, channel, target, verified.sequence, digest);
          const stored = read(channel, target);
          if (stored?.sequence !== verified.sequence || stored.digest !== digest)
            throw new Error("Update replay state was not recorded");
        }
        db.exec("COMMIT");
        return { status: retry ? "already-accepted" as const : "accepted" as const, sequence: verified.sequence };
      } catch (error) {
        if (db.isTransaction) db.exec("ROLLBACK");
        throw error;
      }
    },
  };
}
