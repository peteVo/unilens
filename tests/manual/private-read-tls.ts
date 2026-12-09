// Manual local fixture only (Node native SQLite and OpenSSL 3+):
// node --import tsx tests/manual/private-read-tls.ts
// No production listener, configurable bind address, installed workspace, or device trust-store edits.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomBytes, X509Certificate } from "node:crypto";
import { once } from "node:events";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer, get, type Server } from "node:https";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { TLSSocket } from "node:tls";
import { hash } from "../../apps/api/security";
import { openD1Database } from "../../apps/desktop/d1-adapter.mjs";
import { readPrivateWorkspace } from "../../apps/desktop/private-read-adapter";

async function rehearse() {
  const host = "127.0.0.1", target = "/api/device-sync/snapshot?kind=courses";
  const scratch = await mkdtemp(path.join(os.tmpdir(), "unilens-tls-rehearsal-"));
  let db: ReturnType<typeof openD1Database> | undefined, server: Server | undefined;
  try {
    execFileSync("openssl", ["req", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1",
      "-noenc", "-days", "1", "-subj", "/CN=UniLens local fixture", "-addext", "subjectAltName=IP:127.0.0.1",
      "-addext", "basicConstraints=critical,CA:FALSE", "-addext", "extendedKeyUsage=serverAuth",
      "-keyout", "ephemeral.key", "-out", "ephemeral.crt"], { cwd: scratch, stdio: "ignore", timeout: 5000 });
    const key = await readFile(path.join(scratch, "ephemeral.key"));
    const cert = await readFile(path.join(scratch, "ephemeral.crt"));
    const fingerprint = new X509Certificate(cert).fingerprint256;
    const token = "uld_" + randomBytes(32).toString("hex");
    db = openD1Database(":memory:", { migrationsDir: path.resolve("migrations") });
    await db.batch([
      db.prepare("INSERT INTO users(id,email,password_hash,salt,created_at) VALUES ('u','fixture@example.test','fixture','fixture','2000-01-01')"),
      db.prepare("INSERT INTO courses(id,user_id,name,code,color) VALUES ('c','u','Synthetic course','SYN','sage')"),
      db.prepare(`INSERT INTO paired_devices(id,user_id,device_name,token_hash,scope,created_at,expires_at)
        VALUES ('d','u','Fixture',?,'read_only','2000-01-01','2099-01-01')`).bind(await hash(token)),
    ]);
    const context: { db: D1Database; enabled?: boolean } = { db: db as unknown as D1Database };
    server = createServer({ key, cert, minVersion: "TLSv1.3", requestTimeout: 5000, headersTimeout: 3000 }, (req, res) => {
      // Only this fixture's read target is wired. There is no generic proxy or desktop gateway.
      if (req.method !== "GET" || req.url !== target) { res.writeHead(404).end(); return; }
      const headers = new Headers();
      for (const name of ["authorization", "cookie"] as const) {
        const value = req.headers[name];
        if (value !== undefined) headers.set(name, value);
      }
      void readPrivateWorkspace({ method: req.method, target: req.url, headers }, context).then(async response => {
        const body = await response.text();
        res.writeHead(response.status, Object.fromEntries(response.headers)).end(body);
      }).catch(() => res.writeHead(500).end());
    });
    server.setTimeout(5000, socket => socket.destroy());
    server.maxConnections = 4;
    server.listen(0, host);
    await once(server, "listening");
    const address = server.address() as AddressInfo;
    assert.equal(address.address, host);
    const read = (trust: boolean) => new Promise<{ status: number; body: string }>((resolve, reject) => {
      const req = get({ host, port: address.port, path: target, agent: false, ca: trust ? cert : [],
        rejectUnauthorized: true, minVersion: "TLSv1.3", signal: AbortSignal.timeout(5000),
        headers: trust ? { Authorization: "Bearer " + token } : {} }, async res => {
        try {
          assert(res.socket instanceof TLSSocket && res.socket.authorized);
          assert.equal(res.socket.getPeerCertificate().fingerprint256, fingerprint);
          assert.equal(res.headers["cache-control"], "no-store");
          assert.equal(res.headers["set-cookie"], undefined);
          let body = "";
          for await (const chunk of res) {
            body += chunk.toString();
            assert(Buffer.byteLength(body) <= 4096);
          }
          resolve({ status: res.statusCode!, body });
        } catch (error) { reject(error); }
      });
      req.on("error", reject);
    });
    await assert.rejects(read(false), { code: "DEPTH_ZERO_SELF_SIGNED_CERT" });
    const denied = await read(true);
    assert.equal(denied.status, 403);
    assert.deepEqual(JSON.parse(denied.body), { error: "Device read unavailable." });
    context.enabled = true;
    const allowed = await read(true);
    assert.equal(allowed.status, 200);
    assert.deepEqual(JSON.parse(allowed.body), { kind: "courses", records: [{ id: "c", name: "Synthetic course", code: "SYN" }], next_after: null });
    await db.prepare("UPDATE paired_devices SET revoked_at='2001-01-01' WHERE id='d'").run();
    assert.deepEqual(await read(true), denied);
  } finally {
    try {
      if (server?.listening) {
        const stopped = once(server, "close");
        server.close();
        server.closeAllConnections();
        await stopped;
      }
    } finally { try { db?.close(); } finally { await rm(scratch, { recursive: true, force: true, maxRetries: 3 }); } }
  }
}

rehearse().then(() => console.log("PASS: loopback-only TLS trust, default-off denial, authorized projection, revoked denial; fixtures closed."))
  .catch(() => { console.error("Private-read TLS rehearsal failed. Requires local OpenSSL 3+ and native SQLite."); process.exitCode = 1; });
