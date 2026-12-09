// node --import tsx --test tests/manual/installed-profile-checkpoint.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdir, mkdtemp, readdir, realpath, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { openD1Database } from "../../apps/desktop/d1-adapter.mjs";
import { createBackup } from "../../scripts/backup.ts";
import { holdCheckpoint, inspectCheckpoint } from "./rehearse-installed-profile.mjs";

test("retains two distinct packaged backup shapes and rejects mixed identities or modified content", async () => {
  // Windows can expose its scratch parent using an 8.3 alias; use the same
  // canonical path rule as the packaged rehearsal before creating our fixture.
  const root = await mkdtemp(path.join(await realpath(os.tmpdir()), "unilens-held-checkpoints-"));
  const at = name => path.join(root, name);
  try {
    const profile = at("synthetic-profile");
    await mkdir(profile, { mode: 0o700 });
    const file = path.join(profile, "fixture.db"), backups = path.join(profile, "backups");
    const db = openD1Database(file, { migrationsDir: path.resolve("migrations") });
    const email = "checkpoint@example.test", a = { id: "c1", name: "Course A" }, b = { id: "c2", name: "B-only" };
    const secrets = { SESSION_SECRET: "synthetic-session-only-".repeat(2), FEED_SECRET: "synthetic-feed-only-".repeat(2) };
    const t1 = "2026-01-01T10:00:00.000Z", t2 = "2026-01-01T10:10:00.000Z";
    try {
      await db.prepare("INSERT INTO users(id,email,password_hash,salt,created_at) VALUES ('u1',?,'fixture','fixture',?)").bind(email,t1).run();
      const add = c => db.prepare("INSERT INTO courses(id,user_id,name,code,color) VALUES (?,'u1',?,'QA','sage')").bind(c.id,c.name).run();
      await add(a);
      await createBackup(file, backups, secrets, new Date(t1));
      const first = await holdCheckpoint(profile, t1, at("a"), email, [a]);
      await add(b);
      await createBackup(file, backups, secrets, new Date(t2));
      const second = await holdCheckpoint(profile, t2, at("b"), email, [a,b]);
      assert.notEqual(first["workspace.sqlite"], second["workspace.sqlite"]);
      assert.deepEqual(await inspectCheckpoint(at("a"), email, [a]), first);
      assert.deepEqual(await inspectCheckpoint(at("b"), email, [a,b]), second);
      await assert.rejects(inspectCheckpoint(at("a"), email, [a,b]));
      await assert.rejects(inspectCheckpoint(at("b"), "other@example.test", [a,b]));
      await assert.rejects(holdCheckpoint(profile, t2, at("a"), email, [a,b]));
      assert.deepEqual((await readdir(at("a"))).sort(), ["manifest.json","secrets.json","workspace.sqlite"]);
      await writeFile(path.join(at("b"), "workspace.sqlite"), "broken");
      await assert.rejects(inspectCheckpoint(at("b"), email, [a,b]));
      assert.deepEqual(await inspectCheckpoint(at("a"), email, [a]), first);
    } finally { db.close(); }
  } finally { await rm(root, { recursive: true, force: true }); }
});
