import { constants, type BigIntStats } from "node:fs";
import fs from "node:fs/promises";
import { createHash } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { loadLocalConfig } from "./local-config";

const route = "/api/library/mapped/";
const defaultConfig = fileURLToPath(new URL("../.wrangler/local/config.json", import.meta.url));
const maxBytes = 50_000_000;
const fingerprint = z.string().regex(/^[0-9a-f]{64}$/);
const locatorInput = z.object({
  user_id: z.string().uuid(),
  course_id: z.string().min(1).max(100),
  source_id: z.string().min(1).max(100),
  relative_path: z.string().min(1).max(32_767),
  sha256: fingerprint,
});

function requestPath(url: string | undefined) {
  try {
    return decodeURI(new URL(url ?? "/", "http://127.0.0.1").pathname);
  } catch {
    return url?.split("?", 1)[0] ?? "";
  }
}

function loopbackRequest(req: IncomingMessage) {
  const host = `127.0.0.1:${req.socket.localPort}`;
  return req.headers.host === host &&
    ["127.0.0.1", "::ffff:127.0.0.1"].includes(req.socket.remoteAddress ?? "") &&
    (!req.headers.origin || req.headers.origin === `http://${host}`);
}

async function checkMappedFile(base: string, folders: string[], file: string) {
  if (!(await fs.lstat(base)).isDirectory() || await fs.realpath(base) !== base)
    throw new Error("Folder changed");
  let directory = base;
  for (const component of folders) {
    directory = path.join(directory, component);
    if (!(await fs.lstat(directory)).isDirectory()) throw new Error("Folder changed");
  }
  const candidate = path.join(directory, file);
  const info = await fs.lstat(candidate, { bigint: true });
  if (!info.isFile() || await fs.realpath(candidate) !== candidate)
    throw new Error("PDF changed");
  return info;
}

function sameFile(before: BigIntStats, after: BigIntStats) {
  return before.dev === after.dev && before.ino === after.ino &&
    before.size === after.size && before.mtimeNs === after.mtimeNs && before.ctimeNs === after.ctimeNs;
}

async function readMappedPdf(
  configPath: string,
  locator: z.infer<typeof locatorInput>,
  signal: AbortSignal,
) {
  const config = loadLocalConfig(configPath);
  const mapping = config.material_folders.find((folder) =>
    folder.course_id === locator.course_id && folder.source_id === locator.source_id,
  );
  if (config.user_id !== locator.user_id || !mapping || !path.isAbsolute(mapping.path))
    throw new Error("Mapping unavailable");

  const relative = locator.relative_path;
  const components = relative.split(process.platform === "win32" ? /[\\/]/ : "/");
  if (path.isAbsolute(relative) || components.length > 21 ||
    components.some((part) => !part || part === "." || part === ".." ||
      (process.platform === "win32" && part.includes(":"))))
    throw new Error("Invalid PDF path");
  const file = components.pop()!;
  if (!file.toLowerCase().endsWith(".pdf")) throw new Error("Invalid PDF path");
  const before = await checkMappedFile(mapping.path, components, file);
  if (before.size <= 0n || before.size > BigInt(maxBytes)) throw new Error("Invalid PDF size");
  signal.throwIfAborted();
  const flags = constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0);
  const handle = await fs.open(path.join(mapping.path, ...components, file), flags);
  try {
    const opened = await handle.stat({ bigint: true });
    if (!opened.isFile() || !sameFile(before, opened) ||
      !sameFile(opened, await checkMappedFile(mapping.path, components, file)))
      throw new Error("PDF changed");
    const bytes = Buffer.allocUnsafe(Number(opened.size));
    const hash = createHash("sha256");
    let offset = 0;
    while (offset < bytes.length) {
      signal.throwIfAborted();
      const { bytesRead } = await handle.read(bytes, offset, Math.min(1_048_576, bytes.length - offset), offset);
      if (!bytesRead) throw new Error("PDF changed");
      hash.update(bytes.subarray(offset, offset + bytesRead));
      offset += bytesRead;
    }
    if (!sameFile(opened, await handle.stat({ bigint: true })) ||
      !sameFile(opened, await checkMappedFile(mapping.path, components, file)) ||
      hash.digest("hex") !== locator.sha256)
      throw new Error("PDF changed");
    signal.throwIfAborted();
    return bytes;
  } finally {
    await handle.close();
  }
}

export function createMappedOriginalHandler(upstreamPort = 8787, configPath = defaultConfig) {
  let activeRequests = 0;
  return function mappedOriginal(req: IncomingMessage, res: ServerResponse) {
    const target = requestPath(req.url);
    if (!target.startsWith(route)) return false;
    // Keep originals under the exact /api/ path excluded by the service worker.
    const original = target === req.url?.split("?", 1)[0]
      ? /^([A-Za-z0-9_-]{1,100})\/original$/.exec(target.slice(route.length))
      : null;
    const expected = req.headers["x-unilens-expected-sha256"];
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    function unavailable(status: number) {
      if (res.destroyed) return;
      if (res.headersSent) res.destroy();
      else res.writeHead(status, { "Content-Type": "application/json" })
        .end(JSON.stringify({ error: "Mapped original unavailable." }));
    }
    if (!original) unavailable(404);
    else if (!loopbackRequest(req)) unavailable(403);
    else if (req.method !== "GET") {
      res.setHeader("Allow", "GET");
      unavailable(405);
    } else if (!req.headers.cookie) unavailable(401);
    else if (expected !== undefined && !fingerprint.safeParse(expected).success) unavailable(400);
    else if (activeRequests >= 2) unavailable(503);
    else {
      activeRequests++;
      const disconnect = new AbortController();
      const signal = AbortSignal.any([disconnect.signal, AbortSignal.timeout(15_000)]);
      const closed = new Promise<void>((resolve) => res.once("close", () => {
        disconnect.abort();
        resolve();
      }));
      signal.addEventListener("abort", () => {
        if (!res.destroyed && res.headersSent && !res.writableFinished) res.destroy();
      }, { once: true });
      const cookie = req.headers.cookie;
      void (async () => {
        try {
          const response = await fetch(`http://127.0.0.1:${upstreamPort}${route}${original[1]}/location`, {
            headers: { Cookie: cookie, Accept: "application/json" },
            redirect: "error",
            signal,
          });
          if (!response.ok) {
            await response.body?.cancel();
            unavailable([401, 403, 404, 409].includes(response.status) ? response.status : 503);
            return;
          }
          const locator = locatorInput.parse(await response.json());
          if (expected !== undefined && locator.sha256 !== expected) {
            unavailable(409);
            return;
          }
          const bytes = await readMappedPdf(configPath, locator, signal);
          res.writeHead(200, {
            "Content-Type": "application/pdf",
            "Content-Disposition": "attachment",
            "Content-Length": bytes.length,
            "X-UniLens-Original-SHA256": locator.sha256,
          }).end(bytes);
        } catch {
          unavailable(404);
        } finally {
          await closed;
          activeRequests--;
        }
      })();
    }
    return true;
  };
}
