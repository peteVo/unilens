import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, readdir, rm, stat, symlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { expect, test } from "vitest";
import { SignJWT } from "jose";
import { app } from "../apps/api/index";
import { crypt, hash } from "../apps/api/security";
// @ts-expect-error Electron main-process JS has no module declarations; exercised through a synthetic bridge.
import { inspectSelectedBackup, registerDesktopControls } from "../apps/desktop/desktop-controls.mjs";
import { createD1Adapter, openD1Database } from "../apps/desktop/d1-adapter.mjs";
import { verifyLegacyOriginal } from "../apps/api/library-legacy-integrity";
import { desktopDatabaseName, desktopSecretsName, importLegacyWorkspace } from "../apps/desktop/legacy-storage";
import { applyDesktopWorkspaceLimits, createManagedFileStore, databaseSizeOrZero, desktopFilesDirName, desktopLibraryLimits } from "../apps/desktop/managed-files";
import { createBackup, createDesktopBackup, verifyBackup } from "../scripts/backup";

const migrationsDir = path.resolve("migrations");
const secrets = {
  SESSION_SECRET: "fixture-session-secret-".repeat(2),
  FEED_SECRET: "fixture-calendar-secret-".repeat(2),
};
const feed = "https://moodle.rwth-aachen.de/calendar/export_execute.php?token=synthetic";
const citation = { document_id: "notes", revision_id: "revision", name: "Proof notes", page: 1, saved_index: 1, quote: "A synthetic proof reference." };

async function legacyFixture(root: string) {
  const file = path.join(root, "fixture.sqlite");
  const names = (await readdir(migrationsDir)).filter((name) => name.endsWith(".sql") && name < "0020_").sort();
  const migrations = await Promise.all(names.map((name) => readFile(path.join(migrationsDir, name), "utf8")));
  const pdf = await readFile("tests/fixtures/exercise.pdf");
  const digest = createHash("sha256").update(pdf).digest("hex");
  const feedCipher = await crypt(feed, secrets.FEED_SECRET);
  const db = new DatabaseSync(file);
  try {
    db.exec("BEGIN IMMEDIATE");
    try {
      db.exec('CREATE TABLE "d1_migrations"(id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT UNIQUE,applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL)');
      for (let i = 0; i < names.length; i++) {
        db.exec(migrations[i]);
        db.prepare("INSERT INTO d1_migrations (name) VALUES (?)").run(names[i]);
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
      db.prepare(`INSERT INTO library_revisions (id,document_id,user_id,course_id,name,sha256,byte_length,page_count,created_at,state)
        VALUES ('revision','notes','user','course','Proof notes',?,?,1,'2026-01-01','ready')`).run(digest, pdf.length);
      db.prepare("INSERT INTO library_parts (revision_id,part_index,content) VALUES ('revision',0,?)").run(pdf);
      db.prepare("INSERT INTO sources (id,user_id,name,kind,feed_cipher) VALUES ('source','user','Calendar','feed',?)")
        .run(feedCipher);
      db.prepare(`INSERT INTO study_cards (id,user_id,course_id,source,content,due_day,created_at,updated_at)
        VALUES ('card','user','course',?,?,'2026-01-01','2026-01-01','2026-01-01')`).run(JSON.stringify(citation), JSON.stringify({
        kind: "flashcard", topic: "Proofs", prompt: "Which proof?", answer: "The synthetic proof.",
      }));
      db.exec(`INSERT INTO study_relations(id,user_id,course_id,from_topic,to_topic,kind,confidence,source_card_id,created_at,updated_at)
        VALUES ('relation','user','course','Induction','Proofs','prerequisite','high','card','2026-01-01','2026-01-01')`);
      db.exec("COMMIT");
    } catch (error) {
      if (db.isTransaction) db.exec("ROLLBACK");
      throw error;
    }
    return { file, pdf };
  } finally {
    db.close();
  }
}

async function backupFixture(file: string, root: string) {
  await createBackup(file, root, secrets, new Date("2026-12-06"));
  return path.join(root, (await readdir(root))[0]);
}

// This performs a filesystem backup plus two full import attempts. Allow slower
// shared Windows disks without increasing any production or suite-wide timeout.
test("desktop versioned manifests bind the staged secrets while legacy backup format is unchanged", { timeout: 20_000 }, async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "unilens-secrets-binding-"));
  try {
    const { file } = await legacyFixture(root);
    const backups = path.join(root, "desktop-backups");
    const manifest = await createDesktopBackup(file, backups, secrets, new Date("2026-12-10T12:00:00Z"));
    const selected = path.join(backups, (await readdir(backups))[0]);
    const secretFile = path.join(selected, "secrets.json");
    const manifestFile = path.join(selected, "manifest.json");
    const bytes = await readFile(secretFile);
    expect(manifest).toMatchObject({ manifest_version: 2, secrets_file: {
      bytes: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex"),
    } });
    const target = path.join(root, "restored");
    const attempt = () => importLegacyWorkspace(selected, target, { migrationsDir });
    const changed = Buffer.from(JSON.stringify({ ...secrets, SESSION_SECRET: "x".repeat(secrets.SESSION_SECRET.length) }));
    expect(changed.length).toBe(bytes.length);
    await writeFile(secretFile, changed);
    await expect(verifyBackup(selected)).rejects.toThrow("secrets do not match");
    await expect(attempt()).rejects.toThrow("secrets do not match");
    expect(await readdir(root)).not.toContain("restored");
    expect((await readdir(root)).some(name => name.startsWith(".workspace-import-"))).toBe(false);
    await writeFile(secretFile, bytes);
    const { secrets_file: fingerprint, manifest_version: version, ...legacy } = manifest;
    for (const bad of [{ ...legacy, manifest_version: version }, { ...legacy, secrets_file: fingerprint },
      { ...manifest, manifest_version: 99 }, { ...manifest, secrets_file: { bytes: bytes.length, sha256: "wrong" } }]) {
      await writeFile(manifestFile, JSON.stringify(bad));
      await expect(attempt()).rejects.toThrow("Invalid desktop backup secrets fingerprint");
      expect(await readdir(root)).not.toContain("restored");
    }
    await writeFile(manifestFile, JSON.stringify(manifest));
    await expect(attempt()).resolves.toMatchObject({ created_at: "2026-12-10T12:00:00.000Z" });
    const headless = await createBackup(file, path.join(root, "legacy-backups"), secrets, new Date("2026-12-10T12:00:00Z"));
    expect(headless).not.toHaveProperty("manifest_version");
    expect(headless).not.toHaveProperty("secrets_file");
  } finally { await rm(root, { force: true, recursive: true }); }
});

test("native backup summary is advisory; cancel stages nothing and confirmation binds the exact manifest", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "unilens-native-confirm-"));
  try {
    const target = path.join(root, "imported");
    const file = path.join(root, "manifest.json");
    const manifest = { created_at: "2026-12-10T12:00:00.000Z", counts: { courses: 2, items: 5, ignored: "non-summary detail" } };
    await writeFile(file, JSON.stringify(manifest));
    const selected = await inspectSelectedBackup(root);
    expect(selected).toMatchObject({ date: manifest.created_at, courses: 2, items: 5, legacy: true });
    let pause = 0, importCalls = 0, confirm = false;
    const frame = { url: "http://127.0.0.1:39119/" };
    const webContents = { mainFrame: frame };
    const ipc = new Map<string, (event: unknown) => Promise<string>>();
    const close = registerDesktopControls({
      ipcMain: { handle: (name: string, callback: (event: unknown) => Promise<string>) => ipc.set(name, callback), removeHandler: (name: string) => ipc.delete(name) },
      dialog: {
        showOpenDialog: async () => ({ canceled: false, filePaths: [root] }),
        showMessageBox: async (_window: unknown, options: { defaultId: number; cancelId: number; detail: string }) => {
          expect(options).toMatchObject({ defaultId: 0, cancelId: 0 });
          expect(options.detail).toContain("have not yet been verified");
          expect(options.detail).toContain("older backup");
          expect(options.detail).not.toContain("non-summary detail");
          expect(options.detail).not.toContain(root);
          if (confirm) await writeFile(file, JSON.stringify(manifest) + "\n");
          return { response: confirm ? 1 : 0 };
        },
      },
      window: { isDestroyed: () => false, webContents },
      server: { origin: "http://127.0.0.1:39119", pauseWrites: async () => { pause++; return () => { pause--; }; } },
      db: { prepare: () => ({ first: async () => null }) },
      preferences: { language: "en", storageGiB: 2 },
      importedDirectory: target, migrationsDir,
      importLegacyWorkspace: async (...args: Parameters<typeof importLegacyWorkspace>) => {
        importCalls++;
        await expect(importLegacyWorkspace(...args)).rejects.toThrow("manifest changed after confirmation");
        throw Error("synthetic refusal");
      },
    } as Parameters<typeof registerDesktopControls>[0]);
    try {
      const run = ipc.get("desktop:import")!;
      const event = { sender: webContents, senderFrame: frame };
      await expect(run(event)).resolves.toBe("cancelled");
      expect({ pause, importCalls }).toEqual({ pause: 0, importCalls: 0 });
      expect(await readdir(root)).toEqual(["manifest.json"]);
      confirm = true;
      await expect(run(event)).resolves.toBe("failed");
      expect({ pause, importCalls }).toEqual({ pause: 0, importCalls: 1 });
      expect(await readdir(root)).toEqual(["manifest.json"]);
    } finally { await close(); }
  } finally { await rm(root, { force: true, recursive: true }); }
});

test("native backup summary identifies daily/manual/older pools, account and PDF counts, and rejects invalid metadata", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "unilens-pool-summary-"));
  try {
    const manualRoot = path.join(root, "manual");
    const snap = path.join(manualRoot, "2026-12-10T12-00-00.000Z");
    await mkdir(snap, { recursive: true });
    await writeFile(path.join(manualRoot, ".unilens-backup-pool"), "UniLens desktop backup pool v1: manual\n");
    const manifest = {
      created_at: "2026-12-10T12:00:00.000Z",
      counts: { users: 2, courses: 3, items: 9 },
      managed_files: { ["a".repeat(64)]: 128, ["b".repeat(64)]: 256 },
    };
    await writeFile(path.join(snap, "manifest.json"), JSON.stringify(manifest));
    expect(await inspectSelectedBackup(snap)).toMatchObject({
      pool: "manual", accounts: 2, courses: 3, items: 9, managedFiles: 2, legacy: true,
    });

    await writeFile(path.join(manualRoot, ".unilens-backup-pool"), "UniLens desktop backup pool v1: daily\n");
    expect((await inspectSelectedBackup(snap)).pool).toBe("daily");

    if (process.platform !== "win32") {
      await rm(path.join(manualRoot, ".unilens-backup-pool"));
      const target = path.join(root, "decoy");
      await writeFile(target, "UniLens desktop backup pool v1: manual\n");
      await symlink(target, path.join(manualRoot, ".unilens-backup-pool"));
      expect((await inspectSelectedBackup(snap)).pool).toBe("other");
    }

    for (const invalid of [
      { ...manifest, counts: { ...manifest.counts, users: null } },
      { ...manifest, counts: { ...manifest.counts, users: -1 } },
      { ...manifest, counts: { ...manifest.counts, users: 1.5 } },
      { ...manifest, managed_files: null },
      { ...manifest, managed_files: [] },
      { ...manifest, managed_files: { bad: 10 } },
      { ...manifest, managed_files: { ["a".repeat(64)]: 0 } },
    ]) {
      await writeFile(path.join(snap, "manifest.json"), JSON.stringify(invalid));
      await expect(inspectSelectedBackup(snap)).rejects.toThrow(/Invalid backup/);
    }

    // Confirmation dialog includes pool label, account count, PDF count, and never exposes paths.
    await writeFile(path.join(snap, "manifest.json"), JSON.stringify(manifest));
    await rm(path.join(manualRoot, ".unilens-backup-pool"), { force: true });
    await writeFile(path.join(manualRoot, ".unilens-backup-pool"), "UniLens desktop backup pool v1: manual\n");
    const frame = { url: "http://127.0.0.1:39120/" };
    const webContents = { mainFrame: frame };
    const ipc = new Map<string, (event: unknown) => Promise<string>>();
    let detailSeen = "";
    const close = registerDesktopControls({
      ipcMain: { handle: (name: string, callback: (event: unknown) => Promise<string>) => ipc.set(name, callback), removeHandler: (name: string) => ipc.delete(name) },
      dialog: {
        showOpenDialog: async () => ({ canceled: false, filePaths: [snap] }),
        showMessageBox: async (_window: unknown, options: { detail: string }) => {
          detailSeen = options.detail;
          return { response: 0 };
        },
      },
      window: { isDestroyed: () => false, webContents },
      server: { origin: "http://127.0.0.1:39120", pauseWrites: async () => () => {} },
      db: { prepare: () => ({ first: async () => null }) },
      preferences: { language: "en", storageGiB: 2 },
      importedDirectory: path.join(root, "imported"), migrationsDir,
      importLegacyWorkspace: async () => { throw Error("should not import on cancel"); },
    } as Parameters<typeof registerDesktopControls>[0]);
    try {
      await expect(ipc.get("desktop:import")!({ sender: webContents, senderFrame: frame })).resolves.toBe("cancelled");
      expect(detailSeen).toContain("Manual backup (full workspace)");
      expect(detailSeen).toContain("Local accounts: 2");
      expect(detailSeen).toContain("Managed PDFs: 2");
      expect(detailSeen).not.toContain(root);
    } finally { await close(); }
  } finally { await rm(root, { force: true, recursive: true }); }
});

test("imports a verified legacy backup into a new desktop workspace and preserves evidence and keys", { timeout: 20_000 }, async () => {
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
    // Compare every byte, without a generic deep-equality walk over a SQLite image.
    const afterImport = await readFile(path.join(backup, "workspace.sqlite"));
    expect(afterImport.equals(original), "source backup bytes changed during import").toBe(true);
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

async function authCookie(db: ReturnType<typeof openD1Database>, userId: string, email: string) {
  await db.prepare(
    "INSERT INTO users (id,email,password_hash,salt,created_at) VALUES (?,?,'hash','salt','2026-12-06')",
  ).bind(userId, email).run();
  const token = await new SignJWT({})
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(userId)
    .setExpirationTime("1h")
    .sign(new TextEncoder().encode(secrets.SESSION_SECRET));
  await db.prepare(
    "INSERT INTO sessions (token_hash,user_id,expires_at) VALUES (?,?,'2099-01-01')",
  ).bind(await hash(token), userId).run();
  return `session=${token}`;
}

test("desktop managed file storage persists verified PDFs outside SQLite, enforces quotas and deduplicates deletions", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "unilens-managed-files-"));
  const dbPath = path.join(root, desktopDatabaseName);
  const filesDir = path.join(root, desktopFilesDirName);
  const db = openD1Database(dbPath, { migrationsDir });
  let tightenedDbLimit = 0;
  const managedFiles = createManagedFileStore(filesDir, {
    maxTotalBytes: 2 * 1024 * 1024,
    getDatabaseBytes: () => databaseSizeOrZero(dbPath),
    onUsageChange(managedBytes, limitBytes) {
      tightenedDbLimit = limitBytes - managedBytes;
      db.setStorageLimit(Math.max(4096, tightenedDbLimit));
    },
  });
  const env = {
    ...secrets,
    DB: db as unknown as D1Database,
    LIBRARY_FILES: managedFiles,
    APP_ORIGIN: "http://127.0.0.1:8787",
    ASSETS: { fetch: async () => new Response("not found", { status: 404 }) } as unknown as Fetcher,
  };
  const request = (url: string, init: RequestInit = {}) =>
    app.request(`http://127.0.0.1:8787${url}`, {
      ...init,
      headers: { Origin: env.APP_ORIGIN, ...(init.headers as Record<string, string>) },
    }, env);
  try {
    const ownerCookie = await authCookie(db, "owner-1", "owner@example.test");
    const otherCookie = await authCookie(db, "other-1", "other@example.test");
    await db.prepare("INSERT INTO courses (id,user_id,name,code,color) VALUES ('c1','owner-1','Systems','SYS','sage')").run();
    await db.prepare("INSERT INTO courses (id,user_id,name,code,color) VALUES ('c2','owner-1','Networks','NET','sage')").run();
    await db.prepare("INSERT INTO courses (id,user_id,name,code,color) VALUES ('c-other','other-1','Other','OTH','sage')").run();
    const pdf = await readFile("tests/fixtures/exercise.pdf");
    const sha256 = createHash("sha256").update(pdf).digest("hex");

    async function uploadTo(courseId: string, bytes: Buffer, name: string) {
      const digest = createHash("sha256").update(bytes).digest("hex");
      const start = await request("/api/library/uploads", {
        method: "POST",
        headers: { Cookie: ownerCookie, "Content-Type": "application/json" },
        body: JSON.stringify({
          course_id: courseId, name, source_url: "", sha256: digest,
          byte_length: bytes.byteLength, page_count: 1,
        }),
      });
      expect(start.status).toBe(201);
      const created = await start.json() as { document_id: string; revision_id: string };
      const part = await request(`/api/library/uploads/${created.revision_id}/parts/0`, {
        method: "PUT",
        headers: { Cookie: ownerCookie, "Content-Type": "application/octet-stream" },
        body: new Uint8Array(bytes),
      });
      expect(part.status).toBe(200);
      const finish = await request(`/api/library/uploads/${created.revision_id}/finish`, {
        method: "POST",
        headers: { Cookie: ownerCookie },
      });
      return { created, finish, digest };
    }

    const first = await uploadTo("c1", pdf, "Exercise 1.pdf");
    expect(first.finish.status).toBe(200);
    // SQLite library_parts rows are cleared after atomic managed-file commit.
    expect(await db.prepare("SELECT COUNT(*) AS n FROM library_parts").first("n")).toBe(0);
    expect(managedFiles.totalBytes()).toBe(pdf.length);

    // Reading the revision streams exact bytes back; other account is denied.
    const fetched = await request(`/api/library/revisions/${first.created.revision_id}/parts/0`, {
      headers: { Cookie: ownerCookie },
    });
    expect(fetched.status).toBe(200);
    expect(Buffer.from(await fetched.arrayBuffer())).toEqual(pdf);
    const forbidden = await request(`/api/library/revisions/${first.created.revision_id}/parts/0`, {
      headers: { Cookie: otherCookie },
    });
    expect(forbidden.status).toBe(404);

    // Idempotent PUT part retry on a ready managed revision still succeeds.
    const retryPart = await request(`/api/library/uploads/${first.created.revision_id}/parts/0`, {
      method: "PUT",
      headers: { Cookie: ownerCookie, "Content-Type": "application/octet-stream" },
      body: new Uint8Array(pdf),
    });
    expect(retryPart.status).toBe(200);

    // Same PDF in a second course deduplicates on disk and survives deleting the first document.
    const second = await uploadTo("c2", pdf, "Exercise copy.pdf");
    expect(second.finish.status).toBe(200);
    expect(managedFiles.totalBytes()).toBe(pdf.length);
    const delFirst = await request(`/api/library/documents/${first.created.document_id}`, {
      method: "DELETE",
      headers: { Cookie: ownerCookie },
    });
    expect(delFirst.status).toBe(200);
    expect(managedFiles.totalBytes()).toBe(pdf.length);
    expect((await request(`/api/library/revisions/${second.created.revision_id}/parts/0`, {
      headers: { Cookie: ownerCookie },
    })).status).toBe(200);

    // Quota check: lowering limit below used bytes fails; tight limit rejects a new distinct PDF with 507.
    expect(tightenedDbLimit).toBe(2 * 1024 * 1024 - pdf.length);
    expect(() => managedFiles.setStorageLimit(100)).toThrow(RangeError);
    const currentUsed = managedFiles.totalBytes() + databaseSizeOrZero(dbPath);
    managedFiles.setStorageLimit(currentUsed + 200);
    const bigPdf = Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.alloc(400, 0x41)]);
    const overQuota = await uploadTo("c2", bigPdf, "Over quota.pdf");
    expect(overQuota.finish.status).toBe(507);
    expect(managedFiles.totalBytes()).toBe(pdf.length);

    // Multi-user deduplication + finish vs DELETE race: an in-flight uploading revision for another user
    // protects the shared managed file when owner-1 deletes their last referencing course.
    managedFiles.setStorageLimit(2 * 1024 * 1024);
    const otherStart = await request("/api/library/uploads", {
      method: "POST",
      headers: { Cookie: otherCookie, "Content-Type": "application/json" },
      body: JSON.stringify({
        course_id: "c-other", name: "Shared.pdf", source_url: "", sha256,
        byte_length: pdf.length, page_count: 1,
      }),
    });
    expect(otherStart.status).toBe(201);
    const otherUpload = await otherStart.json() as { document_id: string; revision_id: string };
    expect((await request(`/api/library/uploads/${otherUpload.revision_id}/parts/0`, {
      method: "PUT",
      headers: { Cookie: otherCookie, "Content-Type": "application/octet-stream" },
      body: new Uint8Array(pdf),
    })).status).toBe(200);

    // Deleting owner-1's course must NOT remove the file while other-1's upload references the same hash.
    const delCourse = await request("/api/courses/c2", {
      method: "DELETE",
      headers: { Cookie: ownerCookie },
    });
    expect(delCourse.status).toBe(200);
    expect(managedFiles.totalBytes()).toBe(pdf.length);

    // other-1 finishes upload and reads exact bytes; owner-1 cannot read other-1's revision.
    expect((await request(`/api/library/uploads/${otherUpload.revision_id}/finish`, {
      method: "POST",
      headers: { Cookie: otherCookie },
    })).status).toBe(200);
    const otherRead = await request(`/api/library/revisions/${otherUpload.revision_id}/parts/0`, {
      headers: { Cookie: otherCookie },
    });
    expect(otherRead.status).toBe(200);
    expect(Buffer.from(await otherRead.arrayBuffer())).toEqual(pdf);
    expect((await request(`/api/library/revisions/${otherUpload.revision_id}/parts/0`, {
      headers: { Cookie: ownerCookie },
    })).status).toBe(404);

    // Crash temp file cleanup removes stale .tmp-* without harming committed originals.
    const staleTmp = path.join(filesDir, sha256.slice(0, 2), ".tmp-crash-leftover");
    await writeFile(staleTmp, "partial");
    expect(await managedFiles.pruneTempFiles()).toBe(1);
    expect(managedFiles.totalBytes()).toBe(pdf.length);

    // Deleting the final referencing document prunes the unreferenced managed file from disk.
    expect((await request(`/api/library/documents/${otherUpload.document_id}`, {
      method: "DELETE",
      headers: { Cookie: otherCookie },
    })).status).toBe(200);
    expect(managedFiles.totalBytes()).toBe(0);
  } finally {
    db.close();
    await rm(root, { recursive: true, force: true });
  }
});

test("backups, verification and workspace import round-trip managed files, detect tampering and preserve legacy parts", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "unilens-managed-backup-"));
  const sourceDir = path.join(root, "workspace");
  const dbPath = path.join(sourceDir, desktopDatabaseName);
  const filesDir = path.join(sourceDir, desktopFilesDirName);
  const db = openD1Database(dbPath, { migrationsDir });
  const managedFiles = createManagedFileStore(filesDir, {
    maxTotalBytes: 8 * 1024 * 1024,
    getDatabaseBytes: () => databaseSizeOrZero(dbPath),
  });
  try {
    await db.prepare(
      "INSERT INTO users (id,email,password_hash,salt,created_at) VALUES ('u','m@example.test','h','s','2026-12-06')",
    ).run();
    await db.prepare(
      "INSERT INTO courses (id,user_id,name,code,color) VALUES ('c','u','Algorithms','ALG','sage')",
    ).run();
    await db.prepare(
      "INSERT INTO library_documents (id,user_id,course_id,name,created_at) VALUES ('doc-managed','u','c','Lecture 1','2026-12-06')",
    ).run();
    await db.prepare(
      "INSERT INTO library_documents (id,user_id,course_id,name,created_at) VALUES ('doc-legacy','u','c','Legacy Notes','2026-12-06')",
    ).run();
    const pdf = await readFile("tests/fixtures/exercise.pdf");
    const managedSha = createHash("sha256").update(pdf).digest("hex");
    await managedFiles.put(managedSha, pdf);
    await db.prepare(
      `INSERT INTO library_revisions (id,document_id,user_id,course_id,name,sha256,byte_length,page_count,created_at,state)
       VALUES ('rev-managed','doc-managed','u','c','Lecture 1',?,?,1,'2026-12-06','ready')`,
    ).bind(managedSha, pdf.length).run();

    const legacyBytes = Buffer.from("%PDF-1.4\nLegacy SQLite stored part\n");
    const legacySha = createHash("sha256").update(legacyBytes).digest("hex");
    await db.prepare(
      `INSERT INTO library_revisions (id,document_id,user_id,course_id,name,sha256,byte_length,page_count,created_at,state)
       VALUES ('rev-legacy','doc-legacy','u','c','Legacy Notes',?,?,1,'2026-12-06','ready')`,
    ).bind(legacySha, legacyBytes.length).run();
    await db.prepare(
      "INSERT INTO library_parts (revision_id,part_index,content) VALUES ('rev-legacy',0,?)",
    ).bind(legacyBytes).run();

    const backupsRoot = path.join(root, "backups");
    const manifest = await createBackup(dbPath, backupsRoot, secrets, new Date("2026-12-06T12:00:00.000Z"), {
      managedFilesDir: filesDir,
    });
    expect(manifest.managed_files).toEqual({ [managedSha]: pdf.length });
    const backupDir = path.join(backupsRoot, (await readdir(backupsRoot))[0]);
    expect((await verifyBackup(backupDir)).managed_files).toEqual({ [managedSha]: pdf.length });

    // Import into a clean desktop workspace preserves both managed files and legacy parts, and keeps source intact.
    const importedDir = path.join(root, "profile", "imported-workspace");
    await importLegacyWorkspace(backupDir, importedDir, { migrationsDir });
    const importedFile = path.join(importedDir, desktopFilesDirName, managedSha.slice(0, 2), `${managedSha}.pdf`);
    expect(await readFile(importedFile)).toEqual(pdf);
    expect((await stat(importedFile)).isFile()).toBe(true);
    const restored = new DatabaseSync(path.join(importedDir, desktopDatabaseName), { readOnly: true });
    try {
      expect(await verifyLegacyOriginal(createD1Adapter(restored) as unknown as D1Database,
        "u", "rev-legacy", legacySha, legacyBytes.length, new AbortController().signal)).toBe("verified");
      expect(restored.prepare("SELECT total_changes() AS n").get()?.n).toBe(0);
    } finally { restored.close(); }
    // Original backup remains untouched for rollback.
    expect((await verifyBackup(backupDir)).managed_files).toEqual({ [managedSha]: pdf.length });

    // Oversized combined DB + managed_files limit rejects cleanly without leaving partial state.
    const tightTarget = path.join(root, "profile-tight", "imported-workspace");
    const dbOnlySize = (await stat(path.join(backupDir, "workspace.sqlite"))).size;
    await expect(
      importLegacyWorkspace(backupDir, tightTarget, { migrationsDir, maxDatabaseBytes: dbOnlySize + 1 }),
    ).rejects.toThrow("import limit");
    expect(await readdir(path.dirname(tightTarget))).toEqual([]);

    // Tampering with manifest.json (omitted or wrong managed_files) is rejected by verifyBackup.
    const manifestPath = path.join(backupDir, "manifest.json");
    const validManifest = await readFile(manifestPath, "utf8");
    const omittedManaged = JSON.parse(validManifest);
    delete omittedManaged.managed_files;
    await writeFile(manifestPath, JSON.stringify(omittedManaged));
    await expect(verifyBackup(backupDir)).rejects.toThrow("missing managed_files");
    const wrongSize = JSON.parse(validManifest);
    wrongSize.managed_files[managedSha] = pdf.length + 1;
    await writeFile(manifestPath, JSON.stringify(wrongSize));
    await expect(verifyBackup(backupDir)).rejects.toThrow("size mismatch");
    await writeFile(manifestPath, validManifest);

    // Tampering with a backed-up managed file (extra file, modified byte, symlink) is rejected by verifyBackup.
    const backedFile = path.join(backupDir, desktopFilesDirName, managedSha.slice(0, 2), `${managedSha}.pdf`);
    const extraFile = path.join(backupDir, desktopFilesDirName, managedSha.slice(0, 2), `${"0".repeat(64)}.pdf`);
    await writeFile(extraFile, "unexpected");
    await expect(verifyBackup(backupDir)).rejects.toThrow("Unexpected managed file");
    await rm(extraFile);

    const tampered = Buffer.from(pdf);
    tampered[tampered.length - 1] ^= 0xff;
    await writeFile(backedFile, tampered);
    await expect(verifyBackup(backupDir)).rejects.toThrow("Managed PDF backup fingerprint mismatch");
    await writeFile(backedFile, pdf);

    if (process.platform !== "win32") {
      await rm(backedFile);
      await symlink(path.join(sourceDir, desktopDatabaseName), backedFile);
      await expect(verifyBackup(backupDir)).rejects.toThrow();
      const backupFilesRoot = path.join(backupDir, desktopFilesDirName);
      await rm(backupFilesRoot, { recursive: true, force: true });
      await symlink(filesDir, backupFilesRoot);
      await expect(verifyBackup(backupDir)).rejects.toThrow("invalid");
    }
  } finally {
    db.close();
    await rm(root, { recursive: true, force: true });
  }
});

test("desktop workspace limits scale past web ceilings across a multi-semester corpus and survive restart", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "unilens-scale-"));
  const dbPath = path.join(root, desktopDatabaseName);
  let db = openD1Database(dbPath, { migrationsDir });
  try {
    expect(() => desktopLibraryLimits(0)).toThrow(RangeError);
    expect(() => desktopLibraryLimits(9)).toThrow(RangeError);
    expect(() => desktopLibraryLimits(1.5)).toThrow(RangeError);
    await applyDesktopWorkspaceLimits(db as unknown as D1Database, 2);
    const cookie = await authCookie(db, "student-1", "scale@example.test");
    const courses = ["sem1-alg", "sem1-sys", "sem2-net", "sem2-db", "sem3-ml", "sem3-sec"];
    const filler = "Linear algebra proof derivation theorem ".repeat(80);
    // 6 modules x 90 revisions = 540 revisions (> 500 web cap), 324 MB declared PDF bytes (> 100 MB web cap), > 7 MB indexed text (> 5 MB web cap).
    let index = 0;
    for (const courseId of courses) {
      const statements: D1PreparedStatement[] = [
        db.prepare(
          "INSERT INTO courses (id,user_id,name,code,color) VALUES (?,?,?,?,'sage')",
        ).bind(courseId, "student-1", courseId, courseId.toUpperCase()) as unknown as D1PreparedStatement,
      ];
      for (let doc = 0; doc < 90; doc++) {
        index++;
        const docId = `doc-${courseId}-${doc}`;
        const revId = `rev-${courseId}-${doc}`;
        const sha256 = createHash("sha256").update(revId).digest("hex");
        statements.push(
          db.prepare(
            "INSERT INTO library_documents (id,user_id,course_id,name,created_at) VALUES (?,?,?,?,?)",
          ).bind(docId, "student-1", courseId, `Lecture ${doc + 1}.pdf`, "2026-12-06") as unknown as D1PreparedStatement,
          db.prepare(
            `INSERT INTO library_revisions (id,document_id,user_id,course_id,name,sha256,byte_length,page_count,created_at,state)
             VALUES (?,?,?,?,?,?,600000,10,'2026-12-06','ready')`,
          ).bind(revId, docId, "student-1", courseId, `Lecture ${doc + 1}.pdf`, sha256) as unknown as D1PreparedStatement,
        );
        if (doc < 40) {
          const pages = Array.from({ length: 10 }, (_, pageIndex) => ({
            page: pageIndex + 1,
            text: pageIndex === 6 && doc === 33
              ? `Unique marker ${courseId} page seven eigenvalue decomposition.`
              : `${filler} ${courseId} ${doc} ${pageIndex + 1}`,
          }));
          statements.push(
            db.prepare(
              "INSERT INTO library_revision_text (revision_id,pages,partial) VALUES (?,?,0)",
            ).bind(revId, JSON.stringify(pages)) as unknown as D1PreparedStatement,
          );
        }
      }
      await db.batch(statements);
    }
    expect(await db.prepare("PRAGMA synchronous").first<number>("synchronous")).toBe(1);
    expect(await db.prepare("PRAGMA journal_mode").first<string>("journal_mode")).toBe("wal");
    expect(index).toBe(540);
    // Simulate app restart by closing and reopening SQLite.
    db.close();
    db = openD1Database(dbPath, { migrationsDir });
    const env = {
      ...secrets,
      DB: db as unknown as D1Database,
      APP_ORIGIN: "http://127.0.0.1:8787",
      ASSETS: { fetch: async () => new Response("not found", { status: 404 }) } as unknown as Fetcher,
    };
    const catalog = await app.request(
      "http://127.0.0.1:8787/api/library?course_id=sem2-net",
      { headers: { Cookie: cookie } },
      env,
    );
    expect(catalog.status).toBe(200);
    const { documents } = await catalog.json() as { documents: { id: string }[] };
    expect(documents).toHaveLength(90);

    const search = await app.request(
      "http://127.0.0.1:8787/api/library/search?course_id=sem2-net&query=sem2-net%20eigenvalue",
      { headers: { Cookie: cookie } },
      env,
    );
    expect(search.status).toBe(200);
    const result = await search.json() as { hits: { document_id: string; revision_id: string; page: number }[]; partial: boolean };
    expect(result.partial).toBe(true);
    expect(result.hits).toHaveLength(1);
    expect(result.hits[0]).toMatchObject({
      document_id: "doc-sem2-net-33",
      revision_id: "rev-sem2-net-33",
      page: 7,
    });
    // Cross-module isolation: searching another module must not return sem2-net's unique marker.
    const isolated = await app.request(
      "http://127.0.0.1:8787/api/library/search?course_id=sem1-alg&query=sem2-net%20eigenvalue",
      { headers: { Cookie: cookie } },
      env,
    );
    expect(isolated.status).toBe(200);
    expect((await isolated.json() as { hits: unknown[] }).hits).toHaveLength(0);
  } finally {
    db.close();
    await rm(root, { recursive: true, force: true });
  }
});
