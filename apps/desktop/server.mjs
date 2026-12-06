import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

export const desktopAccessHeader = "x-unilens-desktop";
const types = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript",
  ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png",
  ".webmanifest": "application/manifest+json", ".woff2": "font/woff2", ".woff": "font/woff",
};
const securityHeaders = {
  "Content-Security-Policy": "default-src 'self'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "no-referrer",
};

async function serveStatic(req, res, pathname, root) {
  if (req.method !== "GET" && req.method !== "HEAD") return res.writeHead(405).end();
  const decoded = decodeURIComponent(pathname);
  const file = path.resolve(root, "." + decoded);
  const relative = path.relative(root, file);
  if (relative === ".." || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
    return res.writeHead(403).end();
  }
  const filename = decoded === "/" ? path.join(root, "index.html") : file;
  if (!(await stat(filename).catch(() => undefined))?.isFile()) return res.writeHead(404).end();
  const body = await readFile(filename);
  const cache = pathname.startsWith("/assets/") ? "private, max-age=31536000, immutable" : "no-store";
  res.writeHead(200, {
    ...securityHeaders,
    "Content-Type": types[path.extname(filename)] ?? "application/octet-stream",
    "Content-Length": body.length,
    "Cache-Control": cache,
  }).end(req.method === "HEAD" ? undefined : body);
}

export async function startDesktopServer({ api, appDir, bindings, accessKey, getLocalStatus }) {
  const root = path.resolve(appDir);
  let host;
  let closing;
  let writesPaused = false;
  const writes = new Set();
  async function handle(req, res) {
    const origin = `http://${host}`;
    try {
      const target = new URL(req.url ?? "/", origin);
      if (target.origin !== origin) return res.writeHead(403).end();
      if (target.pathname === "/local-status" && getLocalStatus) {
        if (req.method !== "GET") return res.writeHead(405, { Allow: "GET" }).end();
        return res.writeHead(200, {
          ...securityHeaders, "Content-Type": "application/json", "Cache-Control": "no-store",
        }).end(JSON.stringify(getLocalStatus()));
      }
      if (!target.pathname.startsWith("/api/")) return await serveStatic(req, res, target.pathname, root);
      const { method, headers: incoming } = req;
      const headers = { ...incoming };
      delete headers[desktopAccessHeader];
      delete headers.host;
      delete headers.connection;
      const body = ["GET", "HEAD"].includes(method) ? undefined : Readable.toWeb(req);
      const abort = new AbortController();
      res.once("close", () => abort.abort());
      const request = new Request(target, { method, headers, body, duplex: "half", signal: abort.signal });
      const response = await api.fetch(request, { ...bindings, APP_ORIGIN: origin }, { waitUntil: () => {} });
      const outgoing = { ...Object.fromEntries(response.headers), ...securityHeaders };
      const cookies = response.headers.getSetCookie();
      if (cookies.length) outgoing["set-cookie"] = cookies;
      res.writeHead(response.status, outgoing);
      if (response.body) await pipeline(Readable.fromWeb(response.body), res);
      else res.end();
    } catch (error) {
      if (res.destroyed) return;
      if (res.headersSent) res.destroy();
      else res.writeHead(error instanceof URIError ? 400 : 500, {
        "Content-Type": "application/json", "Cache-Control": "no-store",
      }).end(JSON.stringify({ error: "The desktop request could not be served." }));
    }
  }
  const server = createServer((req, res) => {
    if (req.headers.host !== host || req.headers[desktopAccessHeader] !== accessKey) {
      res.writeHead(403, { "Cache-Control": "no-store" }).end();
      return;
    }
    if (req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS") {
      void handle(req, res);
      return;
    }
    if (writesPaused) {
      res.writeHead(409, { "Content-Type": "application/json", "Cache-Control": "no-store" })
        .end(JSON.stringify({ error: "Workspace import is in progress. Try again after restarting UniLens." }));
      return;
    }
    const write = handle(req, res);
    writes.add(write);
    void write.finally(() => writes.delete(write));
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      host = `127.0.0.1:${server.address().port}`;
      resolve();
    });
  });
  return {
    origin: `http://${host}`,
    async pauseWrites() {
      writesPaused = true;
      await Promise.allSettled(writes);
      return () => { writesPaused = false; };
    },
    close() {
      closing ??= new Promise((resolve) => {
        const timeout = setTimeout(() => server.closeAllConnections(), 2000);
        server.close(() => {
          clearTimeout(timeout);
          resolve();
        });
      });
      return closing;
    },
  };
}
