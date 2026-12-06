import { createHash } from "node:crypto";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { expect, test } from "vitest";
import { crypt } from "../apps/api/security";
import { desktopDatabaseName, desktopSecretsName, importLegacyWorkspace } from "../apps/desktop/legacy-storage";
import { createBackup } from "../scripts/backup";

const migrationsDir = path.resolve("migrations");
const secrets = {
  SESSION_SECRET: "fixture-session-secret-".repeat(2),
  FEED_SECRET: "fixture-calendar-secret-".repeat(2),
};
const feed = "https://moodle.rwth-aachen.de/calendar/export_execute.php?token=synthetic";
const citation = { document_id: "notes", revision_id: "revision", name: "Proof notes", page: 1, saved_index: 1, quote: "A synthetic proof reference." };

async function legacyFixture(root: string) {
  const file = path.join(root, "fixture.sqlite");
  const db = new DatabaseSync(file);
  try {
    db.exec('CREATE TABLE "d1_migrations"(id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT UNIQUE,applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL)');
    const names = (await readdir(migrationsDir)).filter((name) => name.endsWith(".sql") && name < "0020_").sort();
    for (const name of names) {
      db.exec(await readFile(path.join(migrationsDir, name), "utf8"));
      db.prepare("INSERT INTO d1_migrations (name) VALUES (?)").run(name);
    }
    db.exec(`
      INSERT INTO users (id,email,password_hash,salt,created_at)
        VALUES ('user','backup@example.test','fixture','fixture','2026-01-01');
      INSERT INTO courses (id,user_id,name,code,color)
        VALUES ('course','user','Mathematics','MATH','sage');
      INSERT INTO preferences (user_id, language) VALUES ('user','vi');
      INSERT INTO library_documents (id,user_id,course_id,name,created_at)
        VALUES ('notes','user','course','Proof notes','2026-01-01');
    `);
    const pdf = await readFile("tests/fixtures/exercise.pdf");
    const digest = createHash("sha256").update(pdf).digest("hex");
    db.prepare(`INSERT INTO library_revisions (id,document_id,user_id,course_id,name,sha256,byte_length,page_count,created_at,state)
      VALUES ('revision','notes','user','course','Proof notes',?,?,1,'2026-01-01','ready')`).run(digest, pdf.length);
    db.prepare("INSERT INTO library_parts (revision_id,part_index,content) VALUES ('revision',0,?)").run(pdf);
    db.prepare("INSERT INTO sources (id,user_id,name,kind,feed_cipher) VALUES ('source','user','Calendar','feed',?)")
      .run(await crypt(feed, secrets.FEED_SECRET));
    db.prepare(`INSERT INTO study_cards (id,user_id,course_id,source,content,due_day,created_at,updated_at)
      VALUES ('card','user','course',?,?,'2026-01-01','2026-01-01','2026-01-01')`).run(JSON.stringify(citation), JSON.stringify({
      kind: "flashcard", topic: "Proofs", prompt: "Which proof?", answer: "The synthetic proof.",
    }));
    db.exec(`INSERT INTO study_relations(id,user_id,course_id,from_topic,to_topic,kind,confidence,source_card_id,created_at,updated_at)
      VALUES ('relation','user','course','Induction','Proofs','prerequisite','high','card','2026-01-01','2026-01-01')`);
    return { file, pdf };
  } finally {
    db.close();
  }
}

async function backupFixture(file: string, root: string) {
  await createBackup(file, root, secrets, new Date("2026-12-06"));
  return path.join(root, (await readdir(root))[0]);
}

test("imports a verified legacy backup into a new desktop workspace and preserves evidence and keys", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "unilens-desktop-storage-"));
  try {
    const { file, pdf } = await legacyFixture(root);
    const backup = await backupFixture(file, path.join(root, "backup"));
    const original = await readFile(path.join(backup, "workspace.sqlite"));
    const destination = path.join(root, "profile", "workspace");
    const summary = await importLegacyWorkspace(backup, destination, { migrationsDir });
    expect(summary.counts.study_relations).toBe(1);
    await expect(importLegacyWorkspace(backup, destination, { migrationsDir })).rejects.toThrow("new desktop workspace");
    const imported = new DatabaseSync(path.join(destination, desktopDatabaseName), { readOnly: true });
    try {
      const stored = imported.prepare("SELECT id,source,target_course_id FROM study_relations").get();
      expect(stored?.id).toBe("relation");
      expect(stored?.target_course_id).toBe("course");
      expect(JSON.parse(String(stored?.source))).toEqual(citation);
      expect(imported.prepare("SELECT language FROM preferences").get()?.language).toBe("vi");
      expect(Buffer.from(imported.prepare("SELECT content FROM library_parts").get()?.content as Uint8Array)).toEqual(pdf);
      expect(await crypt(String(imported.prepare("SELECT feed_cipher FROM sources").get()?.feed_cipher), secrets.FEED_SECRET, true)).toBe(feed);
      expect(imported.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
    } finally {
      imported.close();
    }
    expect(JSON.parse(await readFile(path.join(destination, desktopSecretsName), "utf8"))).toEqual(secrets);
    expect(await readFile(path.join(backup, "workspace.sqlite"))).toEqual(original);
    expect(await readdir(path.dirname(destination))).toEqual(["workspace"]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("rejects an oversized or incompatible legacy workspace before committing its data", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "unilens-desktop-reject-"));
  try {
    const { file } = await legacyFixture(root);
    const source = new DatabaseSync(file);
    try {
      source.exec("CREATE TABLE unsupported_fixture(id INTEGER PRIMARY KEY)");
    } finally {
      source.close();
    }
    const backup = await backupFixture(file, path.join(root, "backup"));
    const parent = path.join(root, "profile");
    const destination = path.join(parent, "workspace");
    await expect(importLegacyWorkspace(backup, destination, { migrationsDir, maxDatabaseBytes: 32 })).rejects.toThrow("import limit");
    await expect(importLegacyWorkspace(backup, destination, { migrationsDir })).rejects.toThrow("schema does not match");
    expect(await readdir(parent)).toEqual([]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
