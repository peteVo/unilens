// node --import tsx --test tests/manual/installed-profile-checkpoint.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } from "node:fs/promises";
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

test("retains the single pinned managed PDF with its course and rejects modified or extra bytes", async () => {
  const root = await mkdtemp(path.join(await realpath(os.tmpdir()), "unilens-pdf-checkpoint-"));
  const profile = path.join(root, "profile"), originalDir = path.join(profile, "files");
  const file = path.join(profile, "fixture.db"), backupRoot = path.join(profile, "backups"), held = path.join(root, "held");
  const pdf = { courseId: "c1", documentId: "document1", revisionId: "revision1",
    sha256: "2e72a9c6650455d800510f540b32d428698724ee0d4346599d358be43a28e02a", bytes: 815 };
  const expectedCourse = [{id:"c1", name:"Course A"}], email = "checkpoint-pdf@example.test";
  const secrets = { SESSION_SECRET: "synthetic-session-only-".repeat(2), FEED_SECRET: "synthetic-feed-only-".repeat(2) };
  const time = "2026-01-01T10:00:00.000Z";
  const original = await readFile(new URL("../fixtures/blank-page.pdf", import.meta.url));
  try {
    await mkdir(path.join(originalDir, "2e"), {recursive:true, mode:0o700});
    await writeFile(path.join(originalDir, "2e", pdf.sha256 + ".pdf"), original);
    const db = openD1Database(file, { migrationsDir: path.resolve("migrations") });
    try {
      await db.prepare("INSERT INTO users(id,email,password_hash,salt,created_at) VALUES ('u1',?,'fixture','fixture',?)").bind(email,time).run();
      await db.prepare("INSERT INTO courses(id,user_id,name,code,color) VALUES ('c1','u1','Course A','QA','sage')").run();
      await db.prepare("INSERT INTO library_documents(id,user_id,course_id,name,created_at) VALUES ('document1','u1','c1','blank-page.pdf',?)").bind(time).run();
      await db.prepare("INSERT INTO library_revisions(id,document_id,user_id,course_id,name,sha256,byte_length,page_count,created_at,state) VALUES ('revision1','document1','u1','c1','blank-page.pdf',?,?,2,?,'ready')").bind(pdf.sha256,pdf.bytes,time).run();
      await createBackup(file, backupRoot, secrets, new Date(time), {managedFilesDir: originalDir});
      const snapshot = await holdCheckpoint(profile,time,held,email,expectedCourse,pdf);
      assert.equal(snapshot.fixturePdf,pdf.sha256);
      assert.deepEqual(await inspectCheckpoint(held,email,expectedCourse,pdf),snapshot);
      await assert.rejects(inspectCheckpoint(held,email,expectedCourse,{...pdf,revisionId:"wrong"}));
      await assert.rejects(inspectCheckpoint(held,email,expectedCourse));
      const heldFiles = path.join(held,"files","2e");
      await writeFile(path.join(heldFiles,"extra.pdf"), original);
      await assert.rejects(inspectCheckpoint(held,email,expectedCourse,pdf));
      await rm(path.join(heldFiles,"extra.pdf"));
      await writeFile(path.join(heldFiles,pdf.sha256+".pdf"), Buffer.alloc(pdf.bytes));
      await assert.rejects(inspectCheckpoint(held,email,expectedCourse,pdf));
    } finally { db.close(); }
  } finally { await rm(root,{recursive:true,force:true}); }
});
