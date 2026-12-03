import { test, expect } from "vitest";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import http, { type Server } from "node:http";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { SignJWT } from "jose";
import { app } from "../apps/api/index";
import { hash } from "../apps/api/security";
import { createMappedOriginalHandler } from "../scripts/mapped-original";

const owner = "9f7feec4-8bb9-4edd-b198-d313a9172812";
const other = "9037827d-2fb6-41a1-961a-5e517374ed2e";
const route = "/api/library/mapped/material-a";
const secrets = {
  SESSION_SECRET: "mapped-source-test-session-key-123456",
  FEED_SECRET: "mapped-source-test-feed-key-987654321",
};

test("the private locator requires the owner session and an unambiguous available folder revision", async () => {
  const sqlite = new DatabaseSync(":memory:");
  try {
    for (const migration of (await fs.readdir("migrations")).filter((file) => file.endsWith(".sql")).sort())
      sqlite.exec(await fs.readFile("migrations/" + migration, "utf8"));
    const user = sqlite.prepare("INSERT INTO users (id,email,password_hash,salt,created_at) VALUES (?,?,'hash','salt','2026-10-14')");
    const session = sqlite.prepare("INSERT INTO sessions (token_hash,user_id,expires_at) VALUES (?,?,'2099-01-01')");
    async function sign(id: string, email: string) {
      user.run(id, email);
      const token = await new SignJWT({})
        .setProtectedHeader({ alg: "HS256" })
        .setSubject(id)
        .setExpirationTime("1h")
        .sign(new TextEncoder().encode(secrets.SESSION_SECRET));
      session.run(await hash(token), id);
      return "session=" + token;
    }
    const cookie = await sign(owner, "mapped-owner@example.test");
    const otherCookie = await sign(other, "mapped-other@example.test");
    sqlite.prepare("INSERT INTO courses (id,user_id,name,code,color) VALUES ('course',?,'Course','','sage')").run(owner);
    const source = sqlite.prepare("INSERT INTO sources (id,user_id,name,kind) VALUES (?,?,'Source',?)");
    source.run("a-folder", owner, "folder");
    source.run("z-folder", owner, "folder");
    source.run("a-feed", owner, "feed");
    source.run("other-folder", other, "folder");
    const saveMaterial = sqlite.prepare(
      `INSERT INTO materials (id,user_id,course_id,name,pages,content_hash,created_at,managed)
       VALUES (?,?,'course','Synthetic PDF','[]',?,'2026-10-14',?)`,
    );
    saveMaterial.run("material-a", owner, "hash-a", 1);
    saveMaterial.run("material-b", owner, "hash-b", 0);
    const saveFile = sqlite.prepare(
      `INSERT INTO material_files (user_id,source_id,relative_path,material_id,material_ids,file_hash,state)
       VALUES (?,?,?,?,?,?,?)`,
    );
    const clean = "a".repeat(64);
    const different = "b".repeat(64);
    saveFile.run(owner, "z-folder", "First.pdf", "material-a", "[]", clean, "available");
    saveFile.run(owner, "a-folder", "Beta.pdf", null, '["material-a"]', clean, "available");
    saveFile.run(owner, "a-folder", "Alpha.pdf", null, '["material-a"]', clean, "available");
    saveFile.run(owner, "a-folder", "Manual.pdf", "material-b", "[]", clean, "available");
    saveFile.run(owner, "a-folder", "Missing.pdf", "material-a", "[]", different, "missing");
    saveFile.run(owner, "a-folder", "No fingerprint.pdf", "material-a", "[]", "", "available");
    saveFile.run(owner, "a-feed", "Wrong source type.pdf", "material-a", "[]", different, "available");
    saveFile.run(other, "other-folder", "Other.pdf", "material-a", "[]", different, "available");
    const DB = {
      prepare(sql: string) {
        return {
          bind(...args: string[]) {
            return { first: async () => sqlite.prepare(sql).get(...args) ?? null };
          },
        };
      },
    } as unknown as D1Database;
    const request = (url = `http://127.0.0.1:8787${route}/location`, auth = cookie) =>
      app.request(url, { headers: { Cookie: auth } }, { ...secrets, DB });
    const response = await request();
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({
      user_id: owner, course_id: "course", source_id: "a-folder",
      relative_path: "Alpha.pdf", sha256: clean,
    });
    expect((await request(undefined, "")).status).toBe(401);
    expect((await request(undefined, otherCookie)).status).toBe(404);
    expect((await app.request(`http://127.0.0.1:8787${route}/location`, {
      headers: { Cookie: cookie, Authorization: "Bearer synthetic" },
    }, { ...secrets, DB })).status).toBe(403);
    expect((await request(`https://hosted.example.test${route}/location`)).status).toBe(404);
    expect((await request(`http://127.0.0.1:8787${route.replace("/api/", "/%61pi/")}/location`)).status).toBe(404);
    expect((await request("http://127.0.0.1:8787/api/library/mapped/material-b/location")).status).toBe(404);
    saveFile.run(owner, "z-folder", "Conflicting.pdf", "material-a", "[]", different, "available");
    const ambiguous = await request();
    expect(ambiguous.status).toBe(409);
    expect(await ambiguous.json()).toEqual({ error: "Mapped original unavailable." });
  } finally {
    sqlite.close();
  }
});

async function listen(server: Server) {
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return (server.address() as { port: number }).port;
}

function close(server: Server) {
  server.closeAllConnections();
  return new Promise<void>((resolve, reject) => server.close((error) =>
    error ? reject(error) : resolve(),
  ));
}

test("the loopback gateway serves only exact indexed originals inside the configured account folder", async () => {
  const scratch = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "unilens-mapped-")));
  const root = path.join(scratch, "Course folder");
  const nested = path.join(root, "Prüfung Việt Nam");
  const file = path.join(nested, "Übung.pdf");
  const config = path.join(scratch, "config.json");
  const bytes = await fs.readFile("tests/fixtures/exercise.pdf");
  const expected = createHash("sha256").update(bytes).digest("hex");
  await fs.mkdir(nested, { recursive: true });
  await fs.writeFile(file, bytes);
  await fs.writeFile(path.join(scratch, "Outside.pdf"), bytes);
  const mapping = { source_id: "folder", course_id: "course", path: root };
  await fs.writeFile(config, JSON.stringify({ user_id: owner, material_folders: [mapping] }));
  const locator = { user_id: owner, course_id: "course", source_id: "folder", relative_path: path.relative(root, file), sha256: expected };
  let responseBody = locator;
  let responseStatus = 200;
  const requests: { url?: string; cookie?: string }[] = [];
  const upstream = http.createServer((req, res) => {
    requests.push({ url: req.url, cookie: req.headers.cookie });
    if (responseStatus === 302) {
      res.writeHead(302, { Location: "/unexpected" }).end();
      return;
    }
    res.writeHead(responseStatus, { "Content-Type": "application/json" });
    res.end(JSON.stringify(responseBody));
  });
  const serve = createMappedOriginalHandler(await listen(upstream), config);
  const gateway = http.createServer((req, res) => {
    if (!serve(req, res)) res.writeHead(404).end();
  });
  const base = `http://127.0.0.1:${await listen(gateway)}`;
  const cookie = "session=synthetic";
  const request = (init?: { method?: string; headers?: Record<string, string> }) => fetch(base + route + "/original", {
    ...init,
    headers: { Cookie: cookie, ...init?.headers },
  });
  const missing = async () => {
    const response = await request();
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "Mapped original unavailable." });
  };
  try {
    const response = await fetch(base + route + "/original?path=ignored", { headers: { Cookie: cookie } });
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("content-type")).toBe("application/pdf");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("x-unilens-original-sha256")).toBe(expected);
    expect(Buffer.from(await response.arrayBuffer())).toEqual(bytes);
    expect(requests).toEqual([{ url: route + "/location", cookie }]);
    expect((await fetch(base + route + "/original")).status).toBe(401);
    expect((await fetch(base + route + "/location", { headers: { Cookie: cookie } })).status).toBe(404);
    expect((await fetch(base + route.replace("mapped", "%6dapped") + "/location", {
      headers: { Cookie: cookie },
    })).status).toBe(404);
    for (const aliased of [route.replace("/api/", "/%61pi/"), route.replace("mapped", "%6dapped")]) {
      const denied = await fetch(base + aliased + "/original", { headers: { Cookie: cookie } });
      expect(denied.status).toBe(404);
      expect(denied.headers.get("cache-control")).toBe("no-store");
    }
    expect((await request({ method: "POST" })).status).toBe(405);
    expect((await request({ headers: { Origin: "https://external.example.test" } })).status).toBe(403);
    expect((await request({ headers: { "X-UniLens-Expected-SHA256": "INVALID" } })).status).toBe(400);
    expect(requests).toHaveLength(1);
    const pinned = await request({ headers: { "X-UniLens-Expected-SHA256": expected } });
    expect(pinned.status).toBe(200);
    expect(Buffer.from(await pinned.arrayBuffer())).toEqual(bytes);
    const newerRevision = await request({ headers: { "X-UniLens-Expected-SHA256": "f".repeat(64) } });
    expect(newerRevision.status).toBe(409);
    expect(await newerRevision.json()).toEqual({ error: "Mapped original unavailable." });

    for (const update of [
      { user_id: other }, { course_id: "elsewhere" }, { source_id: "other" },
      { relative_path: path.join("..", "Outside.pdf") },
      { relative_path: path.join(scratch, "Outside.pdf") },
      { relative_path: "C:\\Outside.pdf" }, { sha256: "f".repeat(64) },
    ]) {
      responseBody = { ...locator, ...update };
      await missing();
    }
    responseBody = locator;
    responseStatus = 302;
    const beforeRedirect = requests.length;
    await missing();
    expect(requests).toHaveLength(beforeRedirect + 1);
    responseStatus = 401;
    expect((await request()).status).toBe(401);
    responseStatus = 200;

    await fs.writeFile(file, Buffer.alloc(bytes.length, 65));
    await missing();
    await fs.truncate(file, 50_000_001);
    await missing();
    await fs.unlink(file);
    await missing();
    if (process.platform !== "win32") {
      await fs.symlink(path.join(scratch, "Outside.pdf"), file);
      await missing();
      await fs.unlink(file);
      await fs.rmdir(nested);
      await fs.symlink(scratch, nested);
      responseBody = { ...locator, relative_path: path.relative(root, path.join(nested, "Outside.pdf")) };
      await missing();
    }
  } finally {
    await close(gateway);
    await close(upstream);
    await fs.rm(scratch, { recursive: true, force: true });
  }
});
