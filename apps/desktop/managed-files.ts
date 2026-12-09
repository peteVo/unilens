import { createHash, randomUUID } from "node:crypto";
import { constants, existsSync, lstatSync, readdirSync, realpathSync, statSync } from "node:fs";
import { lstat, mkdir, open, readdir, realpath, rename, rm, rmdir } from "node:fs/promises";
import path from "node:path";
import type { BigIntStats } from "node:fs";
import { libraryMaxPdfBytes, type LibraryFileStore, type ManagedIntegrity } from "../../packages/core/library";

export const desktopFilesDirName = "files";
export const managedSha256Pattern = /^[0-9a-f]{64}$/;
const shardPattern = /^[0-9a-f]{2}$/;
const filePattern = /^([0-9a-f]{64})\.pdf$/;

function storageFullError() {
  const error = new Error("Workspace storage is full");
  error.name = "WorkspaceStorageFullError";
  return error;
}

export function assertManagedSha256(sha256: string) {
  if (!managedSha256Pattern.test(sha256)) throw new Error("Invalid managed file fingerprint");
}

export function managedFileRelativePath(sha256: string) {
  assertManagedSha256(sha256);
  return path.join(sha256.slice(0, 2), `${sha256}.pdf`);
}

function measureManagedBytesSync(root: string): number {
  if (!existsSync(root)) return 0;
  const rootStat = lstatSync(root);
  if (!rootStat.isDirectory() || rootStat.isSymbolicLink())
    throw new Error("Managed files directory is invalid");
  const canonicalRoot = realpathSync(root);
  let total = 0;
  for (const shard of readdirSync(canonicalRoot, { withFileTypes: true })) {
    if (!shardPattern.test(shard.name) || shard.isSymbolicLink() || !shard.isDirectory()) continue;
    const shardDir = path.join(canonicalRoot, shard.name);
    for (const entry of readdirSync(shardDir, { withFileTypes: true })) {
      if (entry.isSymbolicLink() || !entry.isFile()) continue;
      const match = filePattern.exec(entry.name);
      if (!match || !match[1].startsWith(shard.name)) continue;
      total += lstatSync(path.join(shardDir, entry.name)).size;
    }
  }
  return total;
}

async function hashFileHandle(handle: Awaited<ReturnType<typeof open>>, expectedSize: bigint, signal?: AbortSignal) {
  const digest = createHash("sha256");
  const chunk = Buffer.allocUnsafe(Math.min(1_048_576, Number(expectedSize)));
  let offset = 0;
  const total = Number(expectedSize);
  while (offset < total) {
    signal?.throwIfAborted();
    const { bytesRead } = await handle.read(chunk, 0, Math.min(chunk.length, total - offset), offset);
    if (!bytesRead) throw new Error("Managed file changed during verification");
    digest.update(chunk.subarray(0, bytesRead));
    offset += bytesRead;
  }
  return digest.digest("hex");
}

function sameVersion(a: BigIntStats, b: BigIntStats) {
  return a.isFile() && b.isFile() && a.nlink === 1n && b.nlink === 1n && a.ino === b.ino && a.dev === b.dev &&
    a.size === b.size && a.ctimeNs === b.ctimeNs && a.mtimeNs === b.mtimeNs;
}

async function syncDirectory(directory: string) {
  let handle: Awaited<ReturnType<typeof open>> | undefined;
  try {
    handle = await open(directory, constants.O_RDONLY);
    await handle.sync();
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (!["EINVAL", "EPERM", "EACCES", "EBADF", "EISDIR"].includes(code ?? "")) throw error;
  } finally {
    await handle?.close().catch(() => undefined);
  }
}

export interface DesktopManagedFileStore extends LibraryFileStore {
  readonly directory: string;
  totalBytes(): number;
  setStorageLimit(bytes: number): void;
  pruneTempFiles(): Promise<number>;
}

export function createManagedFileStore(
  directory: string,
  {
    maxTotalBytes,
    getDatabaseBytes,
    onUsageChange,
  }: {
    maxTotalBytes: number;
    getDatabaseBytes?: () => number;
    onUsageChange?: (managedBytes: number, limitBytes: number) => void;
  },
): DesktopManagedFileStore {
  if (!Number.isSafeInteger(maxTotalBytes) || maxTotalBytes < 1)
    throw new RangeError("Invalid workspace storage limit");
  const root = path.resolve(directory);
  let limitBytes = maxTotalBytes;
  let queue: Promise<unknown> = Promise.resolve();
  let checking = false; // no queue/backlog or simultaneous whole-file scans

  function serialized<T>(work: () => Promise<T>): Promise<T> {
    const run = queue.then(work, work);
    queue = run.catch(() => undefined);
    return run;
  }

  async function resolveVerifiedTarget(sha256: string) {
    assertManagedSha256(sha256);
    const rootStat = await lstat(root);
    if (!rootStat.isDirectory() || rootStat.isSymbolicLink())
      throw new Error("Managed files directory is invalid");
    const canonicalRoot = await realpath(root);
    const shard = path.join(canonicalRoot, sha256.slice(0, 2));
    const shardStat = await lstat(shard);
    if (!shardStat.isDirectory() || shardStat.isSymbolicLink() || await realpath(shard) !== shard)
      throw new Error("Managed files shard is invalid");
    const target = path.join(shard, `${sha256}.pdf`);
    const targetStat = await lstat(target, { bigint: true });
    if (!targetStat.isFile() || targetStat.isSymbolicLink() || await realpath(target) !== target)
      throw new Error("Managed file path is invalid");
    return { canonicalRoot, shard, target, targetStat };
  }

  return {
    directory: root,
    totalBytes() {
      return measureManagedBytesSync(root);
    },
    setStorageLimit(bytes: number) {
      if (!Number.isSafeInteger(bytes) || bytes < 1)
        throw new RangeError("Invalid workspace storage limit");
      const used = measureManagedBytesSync(root) + (getDatabaseBytes?.() ?? 0);
      if (used > bytes) throw new RangeError("The workspace exceeds the configured storage limit");
      limitBytes = bytes;
    },
    async put(sha256: string, bytes: Uint8Array) {
      assertManagedSha256(sha256);
      if (!bytes.byteLength) throw new Error("Managed file is empty");
      const actual = createHash("sha256").update(bytes).digest("hex");
      if (actual !== sha256) throw new Error("Managed file fingerprint mismatch");
      return serialized(async () => {
        await mkdir(root, { recursive: true, mode: 0o700 });
        const rootStat = await lstat(root);
        if (!rootStat.isDirectory() || rootStat.isSymbolicLink())
          throw new Error("Managed files directory is invalid");
        const canonicalRoot = await realpath(root);
        const shard = path.join(canonicalRoot, sha256.slice(0, 2));
        await mkdir(shard, { recursive: true, mode: 0o700 });
        const shardStat = await lstat(shard);
        if (!shardStat.isDirectory() || shardStat.isSymbolicLink() || await realpath(shard) !== shard)
          throw new Error("Managed files shard is invalid");
        const target = path.join(shard, `${sha256}.pdf`);
        try {
          const existing = await lstat(target, { bigint: true });
          if (!existing.isFile() || existing.isSymbolicLink() || await realpath(target) !== target)
            throw new Error("Existing managed file failed integrity verification");
          const handle = await open(target, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
          try {
            const opened = await handle.stat({ bigint: true });
            if (!opened.isFile() || opened.size !== BigInt(bytes.byteLength) ||
                await hashFileHandle(handle, opened.size) !== sha256)
              throw new Error("Existing managed file failed integrity verification");
            return;
          } finally {
            await handle.close();
          }
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
        }
        const used = measureManagedBytesSync(canonicalRoot) + (getDatabaseBytes?.() ?? 0);
        if (used + bytes.byteLength > limitBytes) throw storageFullError();
        const tmp = path.join(shard, `.tmp-${randomUUID()}`);
        const flags = constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | (constants.O_NOFOLLOW ?? 0);
        const handle = await open(tmp, flags, 0o600);
        try {
          let written = 0;
          while (written < bytes.byteLength) {
            const { bytesWritten } = await handle.write(bytes, written, bytes.byteLength - written, written);
            if (!bytesWritten) throw new Error("Short write to managed file");
            written += bytesWritten;
          }
          await handle.sync();
        } catch (error) {
          await handle.close().catch(() => undefined);
          await rm(tmp, { force: true }).catch(() => undefined);
          throw error;
        }
        await handle.close();
        try {
          await rename(tmp, target);
          await syncDirectory(shard);
        } catch (error) {
          await rm(tmp, { force: true }).catch(() => undefined);
          throw error;
        }
        onUsageChange?.(measureManagedBytesSync(canonicalRoot), limitBytes);
      });
    },
    async verifyOriginal(sha256: string, expectedSize: number, signal: AbortSignal): Promise<ManagedIntegrity> {
      if (checking || signal.aborted || !managedSha256Pattern.test(sha256) || !Number.isSafeInteger(expectedSize) ||
          expectedSize < 1 || expectedSize > libraryMaxPdfBytes) return "uncertain";
      checking = true;
      let located = false;
      try {
        const verified = await resolveVerifiedTarget(sha256);
        located = true;
        signal.throwIfAborted();
        if (verified.targetStat.nlink !== 1n) return "unreadable";
        const handle = await open(verified.target, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
        try {
          const before = await handle.stat({ bigint: true });
          if (!sameVersion(before, verified.targetStat)) return "uncertain";
          if (before.size !== BigInt(expectedSize)) return "changed";
          const digest = await hashFileHandle(handle, before.size, signal);
          signal.throwIfAborted();
          const after = await handle.stat({ bigint: true });
          // Don't report the digest of an unlinked/replaced file as the current original.
          const current = await resolveVerifiedTarget(sha256);
          if (signal.aborted || !sameVersion(before, after) || !sameVersion(after, current.targetStat)) return "uncertain";
          return digest === sha256 ? "verified" : "changed";
        } finally {
          await handle.close();
        }
      } catch (error) {
        if (signal.aborted) return "uncertain";
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return located ? "uncertain" : "missing";
        return "unreadable";
      } finally {
        checking = false;
      }
    },
    async readRange(sha256: string, offset: number, length: number, expectedSize: number) {
      assertManagedSha256(sha256);
      if (!Number.isSafeInteger(offset) || offset < 0 ||
          !Number.isSafeInteger(length) || length < 1 ||
          !Number.isSafeInteger(expectedSize) || offset + length > expectedSize)
        throw new RangeError("Invalid managed file range");
      let verified;
      let handle: Awaited<ReturnType<typeof open>>;
      try {
        verified = await resolveVerifiedTarget(sha256);
        handle = await open(verified.target, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
        throw error;
      }
      try {
        const opened = await handle.stat({ bigint: true });
        if (!opened.isFile() || opened.size !== BigInt(expectedSize) ||
            opened.ino !== verified.targetStat.ino || opened.dev !== verified.targetStat.dev)
          throw new Error("Managed file integrity mismatch");
        const buffer = Buffer.allocUnsafe(length);
        let done = 0;
        while (done < length) {
          const { bytesRead } = await handle.read(buffer, done, length - done, offset + done);
          if (!bytesRead) throw new Error("Managed file truncated during read");
          done += bytesRead;
        }
        return new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength);
      } finally {
        await handle.close();
      }
    },
    async delete(sha256: string) {
      assertManagedSha256(sha256);
      return serialized(async () => {
        let verified;
        try {
          verified = await resolveVerifiedTarget(sha256);
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
          throw error;
        }
        await rm(verified.target, { force: true });
        await rmdir(verified.shard).catch(() => undefined);
        onUsageChange?.(measureManagedBytesSync(verified.canonicalRoot), limitBytes);
      });
    },
    async pruneTempFiles() {
      return serialized(async () => {
        if (!existsSync(root)) return 0;
        const rootStat = await lstat(root);
        if (!rootStat.isDirectory() || rootStat.isSymbolicLink())
          throw new Error("Managed files directory is invalid");
        const canonicalRoot = await realpath(root);
        let removed = 0;
        for (const shard of await readdir(canonicalRoot, { withFileTypes: true })) {
          if (!shardPattern.test(shard.name) || shard.isSymbolicLink() || !shard.isDirectory()) continue;
          const shardDir = path.join(canonicalRoot, shard.name);
          for (const entry of await readdir(shardDir, { withFileTypes: true })) {
            if (!entry.name.startsWith(".tmp-") || entry.isSymbolicLink() || !entry.isFile()) continue;
            await rm(path.join(shardDir, entry.name), { force: true });
            removed++;
          }
          await rmdir(shardDir).catch(() => undefined);
        }
        return removed;
      });
    },
  };
}

export function fileSizeOrZero(file: string) {
  try {
    return statSync(file).size;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return 0;
    throw error;
  }
}

export function databaseSizeOrZero(file: string) {
  if (file === ":memory:") return 0;
  return fileSizeOrZero(file) + fileSizeOrZero(file + "-wal") + fileSizeOrZero(file + "-shm");
}

export function desktopLibraryLimits(storageGiB: number) {
  if (!Number.isSafeInteger(storageGiB) || storageGiB < 1 || storageGiB > 8)
    throw new RangeError("Invalid desktop storage limit");
  return {
    libraryAccountBytes: storageGiB * 1024 ** 3,
    libraryMaxRevisions: Math.min(10_000, storageGiB * 2000),
    libraryTextAccountBytes: Math.min(536_870_912, storageGiB * 64 * 1024 * 1024),
  };
}

export async function applyDesktopWorkspaceLimits(db: D1Database, storageGiB: number) {
  const { libraryAccountBytes, libraryMaxRevisions, libraryTextAccountBytes } = desktopLibraryLimits(storageGiB);
  await db.prepare(
    `INSERT INTO workspace_limits(id,library_account_bytes,library_max_revisions,library_text_account_bytes)
     VALUES (1,?,?,?)
     ON CONFLICT(id) DO UPDATE SET
       library_account_bytes=excluded.library_account_bytes,
       library_max_revisions=excluded.library_max_revisions,
       library_text_account_bytes=excluded.library_text_account_bytes`,
  ).bind(libraryAccountBytes, libraryMaxRevisions, libraryTextAccountBytes).run();
}
