import { createHash } from "node:crypto";
import { constants, type BigIntStats } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";

export const maxMappedPdfBytes = 50_000_000;
export const maxMappedFolderDepth = 20;
export const defaultMappedPdfCacheEntries = 2048;
const minCacheStableMs = 50;

export class MappedPdfLimitError extends Error {
  constructor() {
    super("PDF exceeds the mapped file size limit");
  }
}

type MappedPdfIdentity = Pick<BigIntStats, "dev" | "ino" | "size" | "mtimeNs" | "ctimeNs" | "mode">;

export interface MappedPdfCache {
  readonly maxEntries: number;
  readonly size: number;
  readonly hits: number;
  readonly misses: number;
  readonly evictions: number;
  get(candidate: string, stat: MappedPdfIdentity): string | undefined;
  set(candidate: string, stat: MappedPdfIdentity, sha256: string): void;
  delete(candidate: string): void;
  prunePrefix(base: string, keep: ReadonlySet<string>): void;
  clear(): void;
}

function safeComponent(component: string) {
  return component !== "" && component !== "." && component !== ".." && !component.includes("/") &&
    (process.platform !== "win32" || (!component.includes("\\") && !component.includes(":")));
}

export async function checkMappedDirectory(base: string, folders: readonly string[]) {
  if (!path.isAbsolute(base) || folders.length > maxMappedFolderDepth || !folders.every(safeComponent) ||
    !(await fs.lstat(base)).isDirectory() || await fs.realpath(base) !== base)
    throw new Error("Folder changed");
  let directory = base;
  for (const component of folders) {
    directory = path.join(directory, component);
    if (!(await fs.lstat(directory)).isDirectory()) throw new Error("Folder changed");
  }
  if (folders.length && await fs.realpath(directory) !== directory) throw new Error("Folder changed");
  return directory;
}

function sameFile(before: MappedPdfIdentity, after: MappedPdfIdentity) {
  return before.dev === after.dev && before.ino === after.ino && before.size === after.size &&
    before.mtimeNs === after.mtimeNs && before.ctimeNs === after.ctimeNs && before.mode === after.mode;
}

function fileIdentity(stat: MappedPdfIdentity): MappedPdfIdentity {
  return {
    dev: stat.dev,
    ino: stat.ino,
    size: stat.size,
    mtimeNs: stat.mtimeNs,
    ctimeNs: stat.ctimeNs,
    mode: stat.mode,
  };
}

function isCacheable(stat: BigIntStats, settledBefore?: number) {
  if (stat.ino === 0n) return false;
  const mtimeMs = Number(stat.mtimeNs) / 1e6;
  const ctimeMs = Number(stat.ctimeNs) / 1e6;
  // Require real-time settling so same-tick in-place writes never reuse a stale hash.
  const realCutoff = Date.now() - minCacheStableMs;
  if (mtimeMs > realCutoff || ctimeMs > realCutoff) return false;
  if (settledBefore !== undefined && ctimeMs > settledBefore) return false;
  return true;
}

export function createMappedPdfCache(maxEntries = defaultMappedPdfCacheEntries): MappedPdfCache {
  const limit = Number.isInteger(maxEntries) && maxEntries > 0 ? maxEntries : 0;
  const entries = new Map<string, { identity: MappedPdfIdentity; sha256: string }>();
  let hits = 0;
  let misses = 0;
  let evictions = 0;
  return {
    get maxEntries() { return limit; },
    get size() { return entries.size; },
    get hits() { return hits; },
    get misses() { return misses; },
    get evictions() { return evictions; },
    get(candidate, stat) {
      const entry = entries.get(candidate);
      if (!entry) {
        misses++;
        return undefined;
      }
      if (!sameFile(entry.identity, stat)) {
        entries.delete(candidate);
        misses++;
        return undefined;
      }
      entries.delete(candidate);
      entries.set(candidate, entry);
      hits++;
      return entry.sha256;
    },
    set(candidate, stat, sha256) {
      if (limit === 0) return;
      entries.delete(candidate);
      while (entries.size >= limit) {
        const oldest = entries.keys().next().value;
        if (oldest === undefined) break;
        entries.delete(oldest);
        evictions++;
      }
      entries.set(candidate, { identity: fileIdentity(stat), sha256 });
    },
    delete(candidate) {
      entries.delete(candidate);
    },
    prunePrefix(base, keep) {
      if (!path.isAbsolute(base)) return;
      const prefix = base.endsWith(path.sep) ? base : base + path.sep;
      for (const key of entries.keys()) {
        if (key.startsWith(prefix) && !keep.has(key)) entries.delete(key);
      }
    },
    clear() {
      entries.clear();
      hits = 0;
      misses = 0;
      evictions = 0;
    },
  };
}

export const defaultMappedPdfCache = createMappedPdfCache();

async function openVerifiedMappedPdf(base: string, relative: string, { settledBefore, signal, cache }: {
  settledBefore?: number;
  signal?: AbortSignal;
  cache?: MappedPdfCache;
}) {
  signal?.throwIfAborted();
  const components = relative.split(process.platform === "win32" ? /[\\/]/ : "/");
  if (path.isAbsolute(relative) || components.length > maxMappedFolderDepth + 1 || !components.every(safeComponent)) {
    throw new Error("Invalid PDF path");
  }
  const filename = components.pop()!;
  if (!filename.toLowerCase().endsWith(".pdf")) throw new Error("Invalid PDF path");
  const candidate = path.join(base, ...components, filename);
  async function checkPath() {
    await checkMappedDirectory(base, components);
    const info = await fs.lstat(candidate, { bigint: true });
    if (!info.isFile() || await fs.realpath(candidate) !== candidate) throw new Error("PDF changed");
    return info;
  }
  let handle: fs.FileHandle | undefined;
  try {
    const before = await checkPath();
    if (before.size > BigInt(maxMappedPdfBytes)) throw new MappedPdfLimitError();
    if (settledBefore !== undefined && Number(before.mtimeNs) / 1e6 > settledBefore) {
      cache?.delete(candidate);
      return null;
    }
    if (before.size === 0n) throw new Error("PDF is empty");

    const flags = constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0);
    handle = await fs.open(candidate, flags);
    const opened = await handle.stat({ bigint: true });
    async function assertUnchanged() {
      signal?.throwIfAborted();
      try {
        if (!sameFile(opened, await checkPath())) throw new Error("PDF changed");
      } catch (error) {
        cache?.delete(candidate);
        throw error;
      }
    }
    if (!opened.isFile() || !sameFile(before, opened)) throw new Error("PDF changed");
    await assertUnchanged();
    return { candidate, handle, opened, assertUnchanged };
  } catch (error) {
    cache?.delete(candidate);
    await handle?.close();
    throw error;
  }
}

export async function fingerprintMappedPdf(base: string, relative: string, { settledBefore, signal, cache }: {
  settledBefore?: number;
  signal?: AbortSignal;
  cache?: MappedPdfCache;
} = {}) {
  const verified = await openVerifiedMappedPdf(base, relative, { settledBefore, signal, cache });
  if (!verified) return null;
  const { candidate, handle, opened, assertUnchanged } = verified;
  try {
    const cacheable = Boolean(cache && isCacheable(opened, settledBefore));
    if (cacheable) {
      const cached = cache!.get(candidate, opened);
      if (cached !== undefined) return { sha256: cached, cached: true };
    } else {
      cache?.delete(candidate);
    }
    const total = Number(opened.size);
    const chunk = Buffer.allocUnsafe(Math.min(1_048_576, total));
    const digest = createHash("sha256");
    let offset = 0;
    while (offset < total) {
      signal?.throwIfAborted();
      const { bytesRead } = await handle.read(chunk, 0, Math.min(chunk.length, total - offset), offset);
      if (!bytesRead) throw new Error("PDF changed");
      digest.update(chunk.subarray(0, bytesRead));
      offset += bytesRead;
    }
    if (!sameFile(opened, await handle.stat({ bigint: true }))) throw new Error("PDF changed");
    await assertUnchanged();
    const sha256 = digest.digest("hex");
    if (cacheable) cache!.set(candidate, opened, sha256);
    return { sha256, cached: false };
  } catch (error) {
    cache?.delete(candidate);
    throw error;
  } finally {
    await handle.close();
  }
}

export async function readMappedPdf(base: string, relative: string, { settledBefore, signal, cache }: {
  settledBefore?: number;
  signal?: AbortSignal;
  cache?: MappedPdfCache;
} = {}) {
  const verified = await openVerifiedMappedPdf(base, relative, { settledBefore, signal, cache });
  if (!verified) return null;
  const { candidate, handle, opened, assertUnchanged } = verified;
  try {
    const bytes = Buffer.allocUnsafe(Number(opened.size));
    const digest = createHash("sha256");
    let offset = 0;
    while (offset < bytes.length) {
      signal?.throwIfAborted();
      const { bytesRead } = await handle.read(bytes, offset, Math.min(1_048_576, bytes.length - offset), offset);
      if (!bytesRead) throw new Error("PDF changed");
      digest.update(bytes.subarray(offset, offset + bytesRead));
      offset += bytesRead;
    }
    if (!sameFile(opened, await handle.stat({ bigint: true }))) throw new Error("PDF changed");
    await assertUnchanged();
    const sha256 = digest.digest("hex");
    if (cache && isCacheable(opened, settledBefore)) cache.set(candidate, opened, sha256);
    return { bytes, sha256, assertUnchanged };
  } catch (error) {
    cache?.delete(candidate);
    throw error;
  } finally {
    await handle.close();
  }
}
