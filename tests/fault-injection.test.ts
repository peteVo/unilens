import { createHash, generateKeyPairSync, sign } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { isBoundedPng } from "../apps/api/library-png";
import { retrieveModulePassages } from "../apps/api/persistent-retrieval";
import { openD1Database } from "../apps/desktop/d1-adapter.mjs";
import { importLegacyWorkspace } from "../apps/desktop/legacy-storage";
import { createManagedFileStore } from "../apps/desktop/managed-files";
import { createBackup, verifyBackup } from "../scripts/backup";
import { verifyDesktopInstaller } from "../scripts/desktop-artifacts";

const migrationsDir = path.resolve("migrations");
const secrets = {
  SESSION_SECRET: "fault-injection-session-secret-0123456789abcdef",
  FEED_SECRET: "fault-injection-feed-secret-0123456789abcdef",
};

function makeTempDir(prefix: string) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

describe("M26 fault-injection, integrity, quota and crash recovery", () => {
  it("rejects corrupt SQLite DB and tampered managed files during backup verification and legacy import without creating partial workspaces", async () => {
    const root = makeTempDir("unilens-fault-backup-");
    try {
      const srcDir = path.join(root, "source");
      fs.mkdirSync(srcDir, { recursive: true });
      const dbPath = path.join(srcDir, "workspace.sqlite");
      const d1 = openD1Database(dbPath, { migrationsDir });
      try {
        await d1.prepare("INSERT INTO users(id,email,password_hash,salt,created_at) VALUES ('u1','u@example.test','h','s','2026-10-01')").run();
        await d1.prepare("INSERT INTO courses(id,user_id,name,code,color) VALUES ('c1','u1','Math','M1','#3366cc')").run();
        const store = createManagedFileStore(path.join(srcDir, "files"), { maxTotalBytes: 10 * 1024 * 1024 });
        const pdfBytes = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n");
        const sha256 = createHash("sha256").update(pdfBytes).digest("hex");
        await store.put(sha256, new Uint8Array(pdfBytes));
        await d1.prepare("INSERT INTO library_documents(id,user_id,course_id,name,created_at) VALUES ('d1','u1','c1','Notes.pdf','2026-10-01')").run();
        await d1.prepare(
          `INSERT INTO library_revisions(id,document_id,user_id,course_id,name,sha256,byte_length,page_count,created_at,state)
           VALUES ('r1','d1','u1','c1','Notes.pdf',?,?,1,'2026-10-01','ready')`,
        ).bind(sha256, pdfBytes.byteLength).run();
      } finally {
        d1.close();
      }

      const backupRoot = path.join(root, "backups");
      await createBackup(dbPath, backupRoot, secrets, new Date("2026-10-02T00:00:00Z"));
      const backupDir = path.join(backupRoot, fs.readdirSync(backupRoot)[0]);

      // Baseline backup verifies cleanly
      await expect(verifyBackup(backupDir)).resolves.toBeTruthy();

      // 1) Tamper a managed PDF byte -> verifyBackup & importLegacyWorkspace must reject
      const filesDir = path.join(backupDir, "files");
      const shard = fs.readdirSync(filesDir)[0];
      const pdfFile = path.join(filesDir, shard, fs.readdirSync(path.join(filesDir, shard))[0]);
      const originalPdf = fs.readFileSync(pdfFile);
      const tamperedPdf = Buffer.from(originalPdf);
      tamperedPdf[tamperedPdf.length - 1] ^= 0xff;
      fs.writeFileSync(pdfFile, tamperedPdf);

      await expect(verifyBackup(backupDir)).rejects.toThrow();
      const target1 = path.join(root, "import-tampered-pdf");
      await expect(
        importLegacyWorkspace(backupDir, target1, { migrationsDir }),
      ).rejects.toThrow();
      expect(fs.existsSync(target1)).toBe(false);

      // 2) Restore valid PDF, then corrupt workspace.sqlite -> verifyBackup & import must reject
      fs.writeFileSync(pdfFile, originalPdf);
      const backupDbPath = path.join(backupDir, "workspace.sqlite");
      const originalDb = fs.readFileSync(backupDbPath);
      const corruptDb = Buffer.from(originalDb);
      corruptDb.fill(0x55, Math.floor(corruptDb.length / 2), Math.floor(corruptDb.length / 2) + 512);
      fs.writeFileSync(backupDbPath, corruptDb);

      await expect(verifyBackup(backupDir)).rejects.toThrow();
      const target2 = path.join(root, "import-corrupt-db");
      await expect(
        importLegacyWorkspace(backupDir, target2, { migrationsDir }),
      ).rejects.toThrow();
      expect(fs.existsSync(target2)).toBe(false);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("rejects tampered Ed25519 update signatures, modified payloads, wrong targets and version downgrades", async () => {
    const scratch = makeTempDir("unilens-fault-update-");
    try {
      const { publicKey, privateKey } = generateKeyPairSync("ed25519");
      const publicPem = publicKey.export({ type: "spki", format: "pem" }).toString();
      const filename = "UniLens-0.5.0.AppImage";
      const file = path.join(scratch, filename);
      const payload = Buffer.from("synthetic linux appimage payload");
      fs.writeFileSync(file, payload);
      const sha256 = createHash("sha256").update(payload).digest("hex");
      const metadata = Buffer.from(JSON.stringify({
        application: "org.unilens.desktop",
        version: "0.5.0",
        commit: "a".repeat(40),
        artifacts: [
          {
            target: "linux-appimage-x64",
            filename,
            sha256,
            bytes: payload.length,
          },
        ],
      }));
      const signature = sign(null, metadata, privateKey);

      const base = {
        metadata,
        signature,
        publicKey: publicPem,
        target: "linux-appimage-x64" as const,
        file,
        currentVersion: "0.2.0",
      };

      // Authentic upgrade from 0.2.0 -> 0.5.0 passes
      await expect(verifyDesktopInstaller(base)).resolves.toMatchObject({ version: "0.5.0" });

      // Tampered metadata fails signature verification
      const tamperedMeta = Buffer.from(metadata.toString("utf8").replace("0.5.0", "0.5.1"));
      await expect(verifyDesktopInstaller({ ...base, metadata: tamperedMeta })).rejects.toThrow(/signature/i);

      // Downgrade from 0.6.0 -> 0.5.0 rejected
      await expect(verifyDesktopInstaller({ ...base, currentVersion: "0.6.0" })).rejects.toThrow(/not newer/i);

      // Wrong target rejected
      await expect(verifyDesktopInstaller({ ...base, target: "windows-nsis-x64" })).rejects.toThrow(/matching installer/i);

      // Tampered payload hash rejected
      const tamperedPayload = Buffer.from(payload);
      tamperedPayload[0] ^= 0x01;
      fs.writeFileSync(file, tamperedPayload);
      await expect(verifyDesktopInstaller(base)).rejects.toThrow(/SHA-256/);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });

  it("enforces atomic quota rollback on full storage, rejects malformed PNGs and honors AbortSignal cancellation cleanly", async () => {
    const root = makeTempDir("unilens-fault-quota-");
    try {
      const dbPath = path.join(root, "quota.sqlite");
      const db = openD1Database(dbPath, { migrationsDir, maxDatabaseBytes: 2 * 1024 * 1024 });
      try {
        await db.prepare("INSERT INTO users(id,email,password_hash,salt,created_at) VALUES ('u1','u@example.test','h','s','2026-10-01')").run();
        await db.prepare("INSERT INTO courses(id,user_id,name,code,color) VALUES ('c1','u1','CS','CS1','#3366cc')").run();

        // Tighten limit to just above current DB page count so a huge batch write fails cleanly and rolls back
        const pageCount = Number((await db.prepare("PRAGMA page_count").first<{ page_count: number }>())?.page_count ?? 128);
        const pageSize = Number((await db.prepare("PRAGMA page_size").first<{ page_size: number }>())?.page_size ?? 4096);
        db.setStorageLimit((pageCount + 8) * pageSize);
        const bigText = "X".repeat(300_000);
        await expect(
          db.batch([
            db.prepare("INSERT INTO courses(id,user_id,name,code,color) VALUES ('c2','u1','RolledBack','RB','#000000')"),
            db.prepare("INSERT INTO materials(id,user_id,course_id,name,source_url,content_hash,pages,created_at) VALUES ('m1','u1','c2','Big','',?,?,'2026-10-01')")
              .bind("a".repeat(64), JSON.stringify([{ page: 1, text: bigText }])),
          ]),
        ).rejects.toThrow();

        // Rolled back atomically: c2 must not exist and SQLite integrity must remain ok
        const c2 = await db.prepare("SELECT id FROM courses WHERE id='c2'").first();
        expect(c2).toBeNull();
      } finally {
        db.close();
      }
      const checkDb = new DatabaseSync(dbPath, { readOnly: true });
      try {
        expect(checkDb.prepare("PRAGMA quick_check").get()).toEqual({ quick_check: "ok" });
      } finally {
        checkDb.close();
      }

      // Malformed PNG rejection without decompressing untrusted pixels
      const validPng = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR4nGP4DwQACfsD/fteaysAAAAASUVORK5CYII=";
      expect(isBoundedPng(validPng)).toBe(true);
      const rawBytes = Buffer.from(validPng, "base64");
      const badCrc = Buffer.from(rawBytes);
      badCrc[badCrc.length - 1] ^= 0x01;
      expect(isBoundedPng(badCrc.toString("base64"))).toBe(false);
      expect(isBoundedPng(Buffer.concat([rawBytes, Buffer.from("junk")]).toString("base64"))).toBe(false);
      expect(isBoundedPng(Buffer.from("%PDF-1.4\nnot a png").toString("base64"))).toBe(false);

      // Aborted retrieval stops immediately without writing partial embeddings
      const memDb = openD1Database(":memory:", { migrationsDir }) as unknown as D1Database & { close(): void };
      try {
        const controller = new AbortController();
        controller.abort();
        await expect(
          retrieveModulePassages({
            db: memDb,
            user: "u1",
            courseId: "c1",
            materials: [{
              id: "m1",
              course_id: "c1",
              name: "Lecture",
              source_url: "",
              created_at: "2026-10-01",
              pages: [{ page: 1, text: "Graph theory basics" }],
            }],
            question: "Graph",
            signal: controller.signal,
          }),
        ).rejects.toThrow();
      } finally {
        memDb.close();
      }
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
