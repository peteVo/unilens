import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { startDesktopBackups } from "./background.mjs";
import { createCourseCredentials } from "./cloud-key.mjs";
import { createDesktopRuntime } from "./ollama-runtime.mjs";
import { fileURLToPath } from "node:url";
import { openD1Database } from "./d1-adapter.mjs";
import { desktopAccessHeader, startDesktopServer } from "./server.mjs";

const migrationsDir = fileURLToPath(new URL("../../migrations/", import.meta.url));

test("native SQLite runs every migration, preserves returning rows and rolls back a failed batch", async () => {
  const db = openD1Database(":memory:", { migrationsDir });
  try {
    assert.equal(await db.prepare("SELECT name FROM d1_migrations ORDER BY name DESC LIMIT 1").first("name"), "0020_graph_provenance.sql");
    const insert = db.prepare("INSERT INTO users (id,email,password_hash,salt,created_at) VALUES (?1,?2,'synthetic','synthetic','2026-12-06') RETURNING id");
    const one = insert.bind("one", "one@example.test");
    assert.equal(await one.first("id"), "one");
    const duplicate = insert.bind("two", "one@example.test");
    await assert.rejects(db.batch([insert.bind("three", "three@example.test"), duplicate]), /UNIQUE/);
    assert.equal(await db.prepare("SELECT count(*) AS count FROM users").first("count"), 1);
    assert.equal((await db.prepare("DELETE FROM users WHERE id=?").bind("one").run()).meta.changes, 1);
    assert.deepEqual((await db.prepare("PRAGMA foreign_key_check").all()).results, []);
  } finally {
    db.close();
  }
});

test("a failed migration leaves its schema and ledger changes rolled back", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "unilens-native-migrations-"));
  const migrations = path.join(directory, "migrations");
  const database = path.join(directory, "workspace.db");
  await mkdir(migrations);
  try {
    const sql = path.join(migrations, "0001_fixture.sql");
    await writeFile(sql, "CREATE TABLE fixture(id INTEGER PRIMARY KEY); INSERT INTO missing VALUES (1);");
    assert.throws(() => openD1Database(database, { migrationsDir: migrations }), /no such table/);
    await writeFile(sql, "CREATE TABLE fixture(id INTEGER PRIMARY KEY); INSERT INTO fixture VALUES (1);");
    const db = openD1Database(database, { migrationsDir: migrations });
    try {
      assert.equal(await db.prepare("SELECT id FROM fixture").first("id"), 1);
      assert.equal(await db.prepare("SELECT count(*) AS count FROM d1_migrations").first("count"), 1);
    } finally {
      db.close();
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("the native database quota rejects a large write and leaves the workspace writable", async () => {
  const db = openD1Database(":memory:", { maxDatabaseBytes: 16 * 1024 });
  try {
    await db.prepare("CREATE TABLE fixture(data BLOB)").run();
    await assert.rejects(db.batch([
      db.prepare("INSERT INTO fixture VALUES (ZEROBLOB(8))"),
      db.prepare("INSERT INTO fixture VALUES (ZEROBLOB(16384))"),
    ]), { name: "WorkspaceStorageFullError" });
    assert.equal(await db.prepare("SELECT count(*) AS count FROM fixture").first("count"), 0);
    await db.prepare("INSERT INTO fixture VALUES (ZEROBLOB(8))").run();
    assert.equal(await db.prepare("SELECT count(*) AS count FROM fixture").first("count"), 1);
  } finally {
    db.close();
  }
});

test("the desktop gateway keeps its request key private and uses its bound origin", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "unilens-desktop-gateway-"));
  const accessKey = "fixture-only-gateway-key";
  let calls = 0;
  const api = {
    async fetch(request, bindings) {
      calls++;
      assert.equal(request.headers.has(desktopAccessHeader), false);
      assert.equal(new URL(request.url).origin, bindings.APP_ORIGIN);
      return Response.json(await request.json());
    },
  };
  const server = await startDesktopServer({ api, appDir: directory, bindings: {}, accessKey });
  try {
    assert.equal((await fetch(server.origin + "/api/fixture")).status, 403);
    assert.equal(calls, 0);
    const request = await fetch(server.origin + "/api/fixture", {
      method: "POST",
      headers: { [desktopAccessHeader]: accessKey, "Content-Type": "application/json" },
      body: '{"sample":"fixture"}',
    });
    assert.equal(request.status, 200);
    assert.deepEqual(await request.json(), { sample: "fixture" });
    assert.equal(calls, 1);
    const resumeWrites = await server.pauseWrites();
    const paused = await fetch(server.origin + "/api/fixture", {
      method: "POST", headers: { [desktopAccessHeader]: accessKey }, body: "{}",
    });
    assert.equal(paused.status, 409);
    assert.equal(calls, 1);
    resumeWrites();
  } finally {
    await server.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test("desktop backup work skips empty profiles, deduplicates checks and retries without losing success status", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "unilens-desktop-backup-check-"));
  let now = Date.parse("2026-12-06T09:00:00Z");
  let user = false;
  let failure = false;
  let calls = 0;
  const job = startDesktopBackups({
    directory, now: () => now,
    db: { prepare: () => ({ first: async () => user ? { present: 1 } : null }) },
    async createBackup() {
      calls++;
      if (failure) throw new Error("Synthetic backup failure");
    },
  });
  try {
    await job.check();
    assert.equal(calls, 0);
    user = true;
    await Promise.all([job.check(), job.check()]);
    assert.equal(calls, 1);
    const first = job.status().last_backup;
    assert.equal(first, "2026-12-06T09:00:00.000Z");
    now += 24 * 60 * 60 * 1000;
    failure = true;
    await job.check();
    assert.equal(job.status().backup_failed, true);
    assert.equal(job.status().last_backup, first);
    await job.check();
    assert.equal(calls, 2);
    now += 60 * 60 * 1000;
    failure = false;
    await job.check();
    assert.equal(calls, 3);
    assert.equal(job.status().backup_failed, false);
  } finally {
    await job.stop();
    await rm(directory, { recursive: true, force: true });
  }
});

test("cloud credentials refuse the Linux fallback, persist only mock ciphertext and clear the active binding", async () => {
  const profile = await mkdtemp(path.join(os.tmpdir(), "unilens-cloud-key-"));
  const key = "sk-synthetic_fixture_used_only_for_testing";
  const bindings = {};
  let backend = "basic_text";
  const safeStorage = {
    getSelectedStorageBackend: () => backend,
    isEncryptionAvailable: () => true,
    encryptString(value) {
      assert.equal(value, key);
      return Buffer.from("synthetic ciphertext");
    },
    decryptString(value) {
      assert.equal(value.toString(), "synthetic ciphertext");
      return key;
    },
  };
  const open = (env) => createCourseCredentials({ profile, safeStorage, bindings: env, platform: "linux" });
  const credentials = open(bindings);
  try {
    assert.equal(await credentials.save(key), false);
    assert.equal((await credentials.status()).available, false);
    assert.deepEqual(await readdir(profile), []);
    backend = "gnome_libsecret";
    assert.equal(await credentials.save(key), true);
    assert.deepEqual(await credentials.status(), { available: true, stored: true, connected: true, model: "gpt-4.1-mini" });
    assert.equal(await readFile(path.join(profile, "cloud-course-key.bin"), "utf8"), "synthetic ciphertext");
    const restarted = {};
    const restored = open(restarted);
    assert.equal((await restored.status()).connected, true);
    assert.equal(restarted.COURSE_OPENAI_MODEL, "gpt-4.1-mini");
    assert.equal(await restored.clear(), true);
    assert.equal(restarted.COURSE_OPENAI_API_KEY, undefined);
    assert.deepEqual(await readdir(profile), []);
  } finally {
    await credentials.stop();
    await rm(profile, { recursive: true, force: true });
  }
});

test("the runtime launcher leaves existing services alone and owns only the restricted child it starts", async () => {
  const profile = await mkdtemp(path.join(os.tmpdir(), "unilens-runtime-check-"));
  let free = false;
  let starts = 0;
  let exits = 0;
  const mockChild = Object.assign(new EventEmitter(), { exitCode: null, signalCode: null });
  mockChild.kill = () => {
    exits++;
    mockChild.signalCode = "SIGTERM";
    mockChild.emit("exit", null, "SIGTERM");
  };
  const executable = path.join(profile, "fixture-ollama");
  const runtime = createDesktopRuntime(profile, {
    verifyLocal: async () => {},
    findExecutable: async () => executable,
    probePort: async () => free,
    spawnChild(command, args, options) {
      starts++;
      assert.equal(command, executable);
      assert.deepEqual(args, ["serve"]);
      assert.equal(options.shell, false);
      assert.equal(options.env.OLLAMA_HOST, "127.0.0.1:11434");
      assert.equal(options.env.OLLAMA_NO_CLOUD, "1");
      assert.equal(options.env.OLLAMA_MODELS, path.join(profile, "models"));
      assert.equal(options.env.OLLAMA_NUM_PARALLEL, "1");
      return mockChild;
    },
  });
  try {
    assert.equal(await runtime.start(), "already-running");
    assert.equal(starts, 0);
    free = true;
    assert.deepEqual(await Promise.all([runtime.start(), runtime.start()]), ["started", "started"]);
    assert.equal(starts, 1);
    await runtime.stop();
    assert.equal(exits, 1);
  } finally {
    await runtime.stop();
    await rm(profile, { recursive: true, force: true });
  }
});
