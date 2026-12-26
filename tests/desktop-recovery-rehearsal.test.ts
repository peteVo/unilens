import { copyFile, mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { expect, test } from "vitest";
import { crypt } from "../apps/api/security";
import { openD1Database } from "../apps/desktop/d1-adapter.mjs";
import { desktopDatabaseName, desktopSecretsName, importLegacyWorkspace, parseDesktopSecrets } from "../apps/desktop/legacy-storage";
import { createBackup, verifyBackup } from "../scripts/backup";

const migrationsDir = path.resolve("migrations");
const secrets = {
  SESSION_SECRET: "synthetic-only-recovery-session-".repeat(2),
  FEED_SECRET: "synthetic-only-recovery-feed-".repeat(2),
};
const descriptor = { kind: "local_folder", local_path_label: "Synthetic worksheet folder" };
const date = "2030-01-02T03:04:05.000Z";
const database = (directory: string) => path.join(directory, desktopDatabaseName);
const readSecrets = async (directory: string) =>
  parseDesktopSecrets(JSON.parse(await readFile(path.join(directory, desktopSecretsName), "utf8")));

function inspect(file: string) {
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    const history = db.prepare("SELECT name FROM d1_migrations ORDER BY name").all().map(row => row.name);
    const hasOrder = !!db.prepare("SELECT 1 FROM sqlite_schema WHERE name='device_change_order'").get();
    return {
      history,
      accounts: db.prepare("SELECT id FROM users ORDER BY id").all(),
      courses: db.prepare("SELECT id,user_id,name FROM courses ORDER BY id").all(),
      deadlines: db.prepare("SELECT id,user_id,course_id,title,starts_at,status FROM items ORDER BY id").all(),
      changes: db.prepare("SELECT id,user_id,created_at FROM changes ORDER BY id").all(),
      order: hasOrder ? db.prepare("SELECT seq,change_id FROM device_change_order ORDER BY seq").all() : null,
      connector: db.prepare("SELECT id,endpoint_enc FROM university_connectors").get(),
      failedMarker: !!db.prepare("SELECT 1 FROM sqlite_schema WHERE name='fixture_incomplete_upgrade'").get(),
      consistency: db.prepare("PRAGMA integrity_check").get(),
      foreignKeys: db.prepare("PRAGMA foreign_key_check").all(),
    };
  } finally { db.close(); }
}

test("recovers a verified pre-sequence workspace into a clean current profile after a failed trial upgrade", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "unilens-recovery-rehearsal-"));
  try {
    const old = path.join(root, "old-profile"), oldSql = path.join(root, "old-sql");
    const trial = path.join(root, "trial"), trialSql = path.join(root, "trial-sql");
    const recovered = path.join(root, "recovered"), backups = path.join(root, "backups");
    const migrations = (await readdir(migrationsDir)).filter(n => n.endsWith(".sql")).sort();
    const prefix = migrations.filter(n => n < "0027_");
    expect(prefix.at(-1)).toBe("0026_cross_device_access.sql");
    await mkdir(oldSql);
    await mkdir(trialSql);
    for (const n of migrations) {
      await copyFile(path.join(migrationsDir, n), path.join(trialSql, n));
      if (prefix.includes(n)) await copyFile(path.join(migrationsDir, n), path.join(oldSql, n));
    }
    const source = openD1Database(database(old), { migrationsDir: oldSql });
    try {
      await source.batch([
        source.prepare("INSERT INTO users(id,email,password_hash,salt,created_at) VALUES ('u','fixture@example.test','fixture','salt',?)").bind(date),
        source.prepare("INSERT INTO courses(id,user_id,name,code,color) VALUES ('c','u','Pre-upgrade title','FIX','sage')"),
        source.prepare("INSERT INTO items(id,user_id,course_id,title,kind,starts_at,status,verification) VALUES ('due','u','c','Fixture deadline','assignment',?,'open','confirmed')").bind(date),
        ...["change-b", "change-a"].map(id => source.prepare(
          "INSERT INTO changes(id,user_id,title,kind,created_at) VALUES (?,'u','Fixture change','added',?)",
        ).bind(id, date)),
        source.prepare(`INSERT INTO university_connectors(id,user_id,institution_id,kind,label,endpoint_enc,consent_given_at,created_at,updated_at)
          VALUES ('connector','u','fixture','local_folder','Fixture folder',?,?,?,?)`)
          .bind(await crypt(JSON.stringify(descriptor), secrets.FEED_SECRET), date, date, date),
      ]);
      await writeFile(path.join(old, desktopSecretsName), JSON.stringify(secrets), { mode: 0o600 });
      // Online backup on the genuine older WAL-backed desktop adapter, including committed records.
      await createBackup(database(old), backups, await readSecrets(old), new Date(date));
    } finally { source.close(); }

    const names = await readdir(backups);
    expect(names).toHaveLength(1);
    const backup = path.join(backups, names[0]);
    const manifest = await verifyBackup(backup);
    const linked = path.join(root, "linked-snapshot");
    await symlink(backup, linked, "junction");
    await expect(importLegacyWorkspace(linked, trial, { migrationsDir })).rejects.toThrow(/backup directory/i);
    expect(manifest.counts).toMatchObject({ users: 1, courses: 1, items: 1, changes: 2, university_connectors: 1 });
    expect(manifest.counts).not.toHaveProperty("device_change_order");
    const baseline = inspect(database(old));
    expect(baseline.history).toEqual(prefix);
    expect(baseline.accounts).toEqual([{ id: "u" }]);
    expect(baseline.courses).toEqual([{ id: "c", user_id: "u", name: "Pre-upgrade title" }]);
    expect(baseline.deadlines).toEqual([{ id: "due", user_id: "u", course_id: "c", title: "Fixture deadline", starts_at: date, status: "open" }]);
    expect(baseline.changes).toEqual(["change-a", "change-b"].map(id => ({ id, user_id: "u", created_at: date })));
    expect(baseline.connector?.id).toBe("connector");
    expect(baseline.consistency).toEqual({ integrity_check: "ok" });
    expect(baseline.foreignKeys).toEqual([]);
    expect(baseline.order).toBeNull();

    // Production import migrates a copy; 0027 backfills a stable sequence even with identical timestamps.
    await importLegacyWorkspace(backup, trial, { migrationsDir });
    const upgraded = { ...baseline, history: migrations, order: [
      { seq: 1, change_id: "change-a" }, { seq: 2, change_id: "change-b" },
    ] };
    expect(inspect(database(trial))).toEqual(upgraded);

    // Diverge the disposable trial so recovery cannot pass by merely reopening it.
    const trialDb = openD1Database(database(trial), { migrationsDir });
    try { await trialDb.prepare("UPDATE courses SET name='Post-upgrade fixture edit' WHERE id='c'").run(); }
    finally { trialDb.close(); }
    await writeFile(path.join(trial, desktopSecretsName), JSON.stringify({
      SESSION_SECRET: "different-trial-session-value-".repeat(2), FEED_SECRET: "different-trial-feed-value-".repeat(2),
    }));
    const failed = "9999_fixture_failed_upgrade.sql";
    await writeFile(path.join(trialSql, failed), `
      CREATE TABLE fixture_incomplete_upgrade(id TEXT);
      UPDATE items SET course_id=NULL, status='dismissed' WHERE id='due';
      UPDATE courses SET name='Must roll back' WHERE id='c';
      INSERT INTO courses(id,user_id,name,code,color) VALUES ('c','u','Duplicate key','','sage');
    `);
    expect(() => openD1Database(database(trial), { migrationsDir: trialSql }).close())
      .toThrow(/UNIQUE constraint failed: courses.id/);
    const afterFailure = inspect(database(trial));
    expect(afterFailure).toEqual({ ...upgraded, courses: [{ id: "c", user_id: "u", name: "Post-upgrade fixture edit" }] });

    // Explicit data recovery into an unused directory, not an installer rollback or an overwrite.
    await expect(importLegacyWorkspace(backup, trial, { migrationsDir })).rejects.toThrow("new desktop workspace");
    await importLegacyWorkspace(backup, recovered, { migrationsDir });
    const result = inspect(database(recovered));
    expect(result).toEqual(upgraded);
    const keys = await readSecrets(recovered);
    expect(keys).toEqual(secrets);
    expect(JSON.parse(await crypt(String(result.connector?.endpoint_enc), keys.FEED_SECRET, true))).toEqual(descriptor);
    expect(await readSecrets(trial)).not.toEqual(keys);
    expect(inspect(database(trial))).toEqual(afterFailure);
    expect(inspect(database(old))).toEqual(baseline);
    expect(await verifyBackup(backup)).toEqual(manifest);
  } finally { await rm(root, { recursive: true, force: true }); }
});
