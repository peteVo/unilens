import { createHash } from "node:crypto";
import { constants, type BigIntStats } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";

export const maxMappedPdfBytes = 50_000_000;
export const maxMappedFolderDepth = 20;

export class MappedPdfLimitError extends Error {
  constructor() {
    super("PDF exceeds the mapped file size limit");
  }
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

function sameFile(before: BigIntStats, after: BigIntStats) {
  return before.dev === after.dev && before.ino === after.ino && before.size === after.size &&
    before.mtimeNs === after.mtimeNs && before.ctimeNs === after.ctimeNs;
}

export async function readMappedPdf(base: string, relative: string, { settledBefore, signal }: {
  settledBefore?: number;
  signal?: AbortSignal;
} = {}) {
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
  const before = await checkPath();
  if (before.size > BigInt(maxMappedPdfBytes)) throw new MappedPdfLimitError();
  if (settledBefore !== undefined && Number(before.mtimeNs) / 1e6 > settledBefore) return null;
  if (before.size === 0n) throw new Error("PDF is empty");

  const flags = constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0);
  const handle = await fs.open(candidate, flags);
  try {
    const opened = await handle.stat({ bigint: true });
    async function assertUnchanged() {
      signal?.throwIfAborted();
      if (!sameFile(opened, await checkPath())) throw new Error("PDF changed");
    }
    if (!opened.isFile() || !sameFile(before, opened)) throw new Error("PDF changed");
    await assertUnchanged();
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
    return { bytes, sha256: digest.digest("hex"), assertUnchanged };
  } finally {
    await handle.close();
  }
}
