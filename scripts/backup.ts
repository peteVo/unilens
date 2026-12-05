import { DatabaseSync, backup } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { crypt } from "../apps/api/security";
import { validateFeed } from "../packages/core/index";
import { libraryPartBytes } from "../packages/core/library";

const additiveTables = [
  "library_documents",
  "library_revisions",
  "library_parts",
  "library_annotations",
  "library_revision_text",
  "assistant_external_attempts",
  "library_page_translations",
  "library_page_ocr",
  "study_cards",
  "study_reviews",
  "past_exams",
  "study_relations",
];
const optionalTables = ["actions", "materials", "material_files", ...additiveTables];
const tables = [
  "users",
  "courses",
  "sources",
  "items",
  "changes",
  "preferences",
  "sessions",
  "api_tokens",
  ...optionalTables,
];

function hasTable(db: DatabaseSync, table: string) {
  return db.prepare(
    "SELECT 1 FROM sqlite_master WHERE type='table' AND name=?",
  ).get(table) !== undefined;
}

async function checksum(file: string) {
  const hash = createHash("sha256");
  for await (const bytes of fs.createReadStream(file)) hash.update(bytes);
  return hash.digest("hex");
}

function verifyLibraryOriginals(db: DatabaseSync) {
  const parts = db.prepare(
    "SELECT part_index,content FROM library_parts WHERE revision_id=? ORDER BY part_index",
  );
  const originals = db.prepare(
    "SELECT id,sha256,byte_length FROM library_revisions WHERE state='ready'",
  );
  for (const original of originals.iterate()) {
    const hash = createHash("sha256");
    const expected = Number(original.byte_length);
    let offset = 0;
    for (const part of parts.iterate(String(original.id))) {
      assert(part.content instanceof Uint8Array);
      assert.equal(part.part_index, offset / libraryPartBytes);
      assert.equal(part.content.length, Math.min(libraryPartBytes, expected - offset));
      hash.update(part.content);
      offset += part.content.length;
    }
    assert.equal(offset, expected);
    assert.equal(hash.digest("hex"), original.sha256, "PDF backup fingerprint mismatch");
  }
}

export function findDatabase(root: string) {
  const candidates = fs
    .readdirSync(root, { recursive: true, withFileTypes: true })
    .filter(
      (e) =>
        e.isFile() &&
        e.name.endsWith(".sqlite") &&
        e.name !== "metadata.sqlite",
    )
    .map((e) => path.join(e.parentPath, e.name))
    .filter((file) => {
      const db = new DatabaseSync(file, { readOnly: true });
      try {
        return !!db
          .prepare(
            "SELECT name FROM sqlite_master WHERE type='table' AND name='users'",
          )
          .get();
      } finally {
        db.close();
      }
    });
  assert.equal(candidates.length, 1, "Expected one local UniLens database");
  return candidates[0];
}
export async function verifyBackup(directory: string) {
  const manifest = JSON.parse(
    fs.readFileSync(path.join(directory, "manifest.json"), "utf8"),
  );
  const file = path.join(directory, "workspace.sqlite");
  assert.equal(await checksum(file), manifest.sha256);
  const secrets = JSON.parse(
    fs.readFileSync(path.join(directory, "secrets.json"), "utf8"),
  );
  assert(
    secrets.FEED_SECRET?.length >= 32 && secrets.SESSION_SECRET?.length >= 32,
  );
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "unilens-restore-"));
  try {
    const restored = path.join(scratch, "workspace.sqlite");
    fs.copyFileSync(file, restored);
    const db = new DatabaseSync(restored, { readOnly: true });
    try {
      assert.equal(
        Object.values(db.prepare("PRAGMA integrity_check").get()!)[0],
        "ok",
      );
      assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
      for (const table of tables) {
        if (optionalTables.includes(table) && !(table in manifest.counts)) {
          if (additiveTables.includes(table))
            assert(!hasTable(db, table), "Backup manifest is missing " + table);
          continue;
        }
        assert.equal(
          db.prepare("SELECT COUNT(*) AS n FROM " + table).get()!.n,
          manifest.counts[table],
        );
      }
      if ("library_revisions" in manifest.counts) verifyLibraryOriginals(db);
      for (const row of db
        .prepare("SELECT feed_cipher FROM sources WHERE feed_cipher IS NOT NULL")
        .all()) {
        validateFeed(
          await crypt(String(row.feed_cipher), secrets.FEED_SECRET, true),
        );
      }
      return manifest;
    } finally {
      db.close();
    }
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
}
export async function createBackup(
  file: string,
  root: string,
  secrets: { SESSION_SECRET: string; FEED_SECRET: string },
  now = new Date(),
) {
  fs.mkdirSync(root, { recursive: true, mode: 0o700 });
  const name = now.toISOString().replaceAll(":", "-");
  const directory = path.join(root, ".pending-" + name);
  fs.mkdirSync(directory, { mode: 0o700 });
  try {
    const db = new DatabaseSync(file, { readOnly: true, timeout: 5000 });
    try {
      await backup(db, path.join(directory, "workspace.sqlite"));
    } finally {
      db.close();
    }
    const snapshot = new DatabaseSync(
      path.join(directory, "workspace.sqlite"),
      { readOnly: true },
    );
    let counts;
    try {
      counts = Object.fromEntries(
        tables
          .filter((table) => !optionalTables.includes(table) || hasTable(snapshot, table))
          .map((table) => [
            table,
            snapshot.prepare("SELECT COUNT(*) AS n FROM " + table).get()!.n,
          ]),
      );
    } finally {
      snapshot.close();
    }
    const manifest = {
      created_at: now.toISOString(),
      counts,
      sha256: await checksum(path.join(directory, "workspace.sqlite")),
    };
    fs.writeFileSync(
      path.join(directory, "secrets.json"),
      JSON.stringify(secrets),
      { mode: 0o600 },
    );
    fs.writeFileSync(
      path.join(directory, "manifest.json"),
      JSON.stringify(manifest),
    );
    await verifyBackup(directory);
    fs.renameSync(directory, path.join(root, name));
    const completed = fs
      .readdirSync(root)
      .filter((n) => /^\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d\.\d{3}Z$/.test(n))
      .sort()
      .reverse();
    for (const old of completed.slice(7)) {
      const target = path.resolve(root, old);
      assert.equal(path.dirname(target), path.resolve(root));
      if (
        fs.lstatSync(target).isDirectory() &&
        !fs.lstatSync(target).isSymbolicLink()
      )
        fs.rmSync(target, { recursive: true });
    }
    return manifest;
  } catch (error) {
    assert.equal(path.dirname(path.resolve(directory)), path.resolve(root));
    fs.rmSync(directory, { recursive: true, force: true });
    throw error;
  }
}
