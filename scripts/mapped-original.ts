import type { IncomingMessage, ServerResponse } from "node:http";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { loadLocalConfig } from "./local-config";
import { readMappedPdf } from "./mapped-pdf";

const route = "/api/library/mapped/";
const defaultConfig = fileURLToPath(new URL("../.wrangler/local/config.json", import.meta.url));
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

async function readMappedOriginal(
  configPath: string,
  locator: z.infer<typeof locatorInput>,
  signal: AbortSignal,
) {
  const config = loadLocalConfig(configPath);
  const mapping = config.material_folders.find((folder) =>
    folder.course_id === locator.course_id && folder.source_id === locator.source_id,
  );
  if (config.user_id !== locator.user_id || !mapping)
    throw new Error("Mapping unavailable");
  const pdf = await readMappedPdf(mapping.path, locator.relative_path, { signal });
  if (!pdf || pdf.sha256 !== locator.sha256) throw new Error("PDF changed");
  signal.throwIfAborted();
  return pdf.bytes;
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
          const bytes = await readMappedOriginal(configPath, locator, signal);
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
