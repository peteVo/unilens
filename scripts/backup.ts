import { DatabaseSync, backup } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { crypt } from "../apps/api/security";
import { validateConnectorUrl, type ConnectorKind } from "../packages/core/connectors";
import { validateFeed } from "../packages/core/index";
import { libraryPartBytes } from "../packages/core/library";
import { desktopFilesDirName, managedSha256Pattern } from "../apps/desktop/managed-files";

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
  "workspace_limits",
  "retrieval_embeddings",
  "translation_glossary",
  "translation_memory",
  "tutor_conversations",
  "tutor_messages",
  "university_connectors",
  "paired_devices",
  "device_sync_acks",
  "device_change_counters",
  "device_change_order",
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

function pathExistsNoFollow(target: string) {
  try {
    fs.lstatSync(target);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw error;
  }
}

export function assertBackupDirectory(directory: string) {
  const info = fs.lstatSync(path.resolve(directory));
  assert(info.isDirectory() && !info.isSymbolicLink(), "Backup directory must not be a link");
}

function assertRegularFileNoFollow(target: string) {
  const info = fs.lstatSync(target);
  assert(info.isFile() && !info.isSymbolicLink(), "Backup entry must be a regular file");
}

async function checksum(file: string) {
  assertRegularFileNoFollow(file);
  const hash = createHash("sha256");
  for await (const bytes of fs.createReadStream(file)) hash.update(bytes);
  return hash.digest("hex");
}

async function verifyLibraryOriginals(
  db: DatabaseSync,
  directory: string,
  manifest: { managed_files?: Record<string, number> },
) {
  const parts = db.prepare(
    "SELECT part_index,content FROM library_parts WHERE revision_id=? ORDER BY part_index",
  );
  const originals = db.prepare(
    "SELECT id,sha256,byte_length FROM library_revisions WHERE state='ready'",
  );
  const expectedManaged = new Map<string, number>();
  for (const original of originals.iterate()) {
    const expected = Number(original.byte_length);
    const sha256 = String(original.sha256);
    const hash = createHash("sha256");
    let offset = 0;
    let count = 0;
    for (const part of parts.iterate(String(original.id))) {
      count++;
      assert(part.content instanceof Uint8Array);
      assert.equal(part.part_index, offset / libraryPartBytes);
      assert.equal(part.content.length, Math.min(libraryPartBytes, expected - offset));
      hash.update(part.content);
      offset += part.content.length;
    }
    if (count > 0) {
      assert.equal(offset, expected);
      assert.equal(hash.digest("hex"), sha256, "PDF backup fingerprint mismatch");
    } else {
      assert(managedSha256Pattern.test(sha256), "Invalid managed PDF fingerprint");
      const previous = expectedManaged.get(sha256);
      assert(previous === undefined || previous === expected, "Conflicting managed PDF byte length");
      expectedManaged.set(sha256, expected);
    }
  }
  const filesRoot = path.join(directory, desktopFilesDirName);
  if (expectedManaged.size === 0) {
    assert.equal(manifest.managed_files, undefined, "Unexpected managed_files entry in backup manifest");
    assert(!pathExistsNoFollow(filesRoot), "Unexpected managed files directory in backup");
    return;
  }
  assert(
    manifest.managed_files &&
      typeof manifest.managed_files === "object" &&
      !Array.isArray(manifest.managed_files),
    "Backup manifest is missing managed_files",
  );
  const manifestEntries = Object.entries(manifest.managed_files);
  assert.equal(manifestEntries.length, expectedManaged.size, "Backup managed_files count mismatch");
  const rootStat = fs.lstatSync(filesRoot);
  assert(rootStat.isDirectory() && !rootStat.isSymbolicLink(), "Backup managed files directory is invalid");
  const canonicalRoot = fs.realpathSync(filesRoot);
  const verifiedPaths = new Set<string>();
  for (const [sha256, expectedSize] of expectedManaged) {
    assert.equal(manifest.managed_files[sha256], expectedSize, "Backup managed file size mismatch");
    const shard = path.join(canonicalRoot, sha256.slice(0, 2));
    const shardStat = fs.lstatSync(shard);
    assert(shardStat.isDirectory() && !shardStat.isSymbolicLink() && fs.realpathSync(shard) === shard);
    const target = path.join(shard, `${sha256}.pdf`);
    const targetStat = fs.lstatSync(target);
    assert(targetStat.isFile() && !targetStat.isSymbolicLink() && fs.realpathSync(target) === target);
    assert.equal(targetStat.size, expectedSize, "Managed PDF backup size mismatch");
    assert.equal(await checksum(target), sha256, "Managed PDF backup fingerprint mismatch");
    verifiedPaths.add(target);
  }
  let discovered = 0;
  for (const shardEntry of fs.readdirSync(canonicalRoot, { withFileTypes: true })) {
    assert(shardEntry.isDirectory() && !shardEntry.isSymbolicLink(), "Unexpected entry in backup files directory");
    const shard = path.join(canonicalRoot, shardEntry.name);
    for (const fileEntry of fs.readdirSync(shard, { withFileTypes: true })) {
      assert(fileEntry.isFile() && !fileEntry.isSymbolicLink(), "Unexpected entry in backup files shard");
      const full = path.join(shard, fileEntry.name);
      assert(verifiedPaths.has(full), "Unexpected managed file in backup");
      discovered++;
    }
  }
  assert.equal(discovered, verifiedPaths.size, "Managed backup file count mismatch");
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
function secretsFingerprint(bytes: Buffer) {
  return { bytes: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex") };
}

// Legacy manifests have neither field. Never treat a partial or future version as legacy.
export function checkDesktopBackupSecrets(manifest: unknown, bytes: Buffer) {
  if (!manifest || typeof manifest !== "object" || Array.isArray(manifest))
    throw new Error("Invalid desktop backup manifest");
  const metadata = manifest as Record<string, unknown>;
  if (!Object.hasOwn(metadata, "manifest_version") && !Object.hasOwn(metadata, "secrets_file")) return;
  const entry = metadata.secrets_file as Record<string, unknown> | null;
  if (metadata.manifest_version !== 2 || !entry || typeof entry !== "object" || Array.isArray(entry) ||
      !Number.isSafeInteger(entry.bytes) || (entry.bytes as number) < 1 || (entry.bytes as number) > 8192 ||
      typeof entry.sha256 !== "string" || !/^[0-9a-f]{64}$/.test(entry.sha256))
    throw new Error("Invalid desktop backup secrets fingerprint");
  const actual = secretsFingerprint(bytes);
  if (entry.bytes !== actual.bytes || entry.sha256 !== actual.sha256)
    throw new Error("Desktop backup secrets do not match its manifest");
}

export function createDesktopBackup(
  file: string,
  root: string,
  secrets: { SESSION_SECRET: string; FEED_SECRET: string },
  now = new Date(),
  options?: { managedFilesDir?: string },
) {
  return createBackup(file, root, secrets, now, { ...options, desktopManifest: true });
}

export async function verifyBackup(directory: string) {
  assertBackupDirectory(directory);
  const manifestPath = path.join(directory, "manifest.json");
  const file = path.join(directory, "workspace.sqlite");
  const secretsPath = path.join(directory, "secrets.json");
  assertRegularFileNoFollow(manifestPath);
  assertRegularFileNoFollow(file);
  assertRegularFileNoFollow(secretsPath);
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  if (Object.hasOwn(manifest, "manifest_version") || Object.hasOwn(manifest, "secrets_file"))
    assert(fs.lstatSync(secretsPath).size <= 8192, "Desktop backup secrets exceed the verification limit");
  const secretsBytes = fs.readFileSync(secretsPath);
  checkDesktopBackupSecrets(manifest, secretsBytes);
  assert.equal(await checksum(file), manifest.sha256);
  const secrets = JSON.parse(secretsBytes.toString("utf8"));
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
      if ("library_revisions" in manifest.counts)
        await verifyLibraryOriginals(db, directory, manifest);
      else
        assert(!pathExistsNoFollow(path.join(directory, desktopFilesDirName)), "Unexpected managed files directory in backup");
      for (const row of db
        .prepare("SELECT feed_cipher FROM sources WHERE feed_cipher IS NOT NULL")
        .all()) {
        validateFeed(
          await crypt(String(row.feed_cipher), secrets.FEED_SECRET, true),
        );
      }
      if (hasTable(db, "university_connectors")) {
        for (const row of db
          .prepare("SELECT kind,institution_id,endpoint_enc FROM university_connectors WHERE endpoint_enc IS NOT NULL")
          .all()) {
          const decoded = JSON.parse(
            await crypt(String(row.endpoint_enc), secrets.FEED_SECRET, true),
          ) as { kind?: string; endpoint_url?: string; api_token?: string; local_path_label?: string };
          assert.equal(decoded.kind, row.kind, "Connector secret kind mismatch in backup");
          if (decoded.kind === "local_folder") {
            assert(typeof decoded.local_path_label === "string" && decoded.local_path_label.length > 0);
          } else {
            validateConnectorUrl(
              String(decoded.endpoint_url ?? ""),
              String(row.institution_id),
              decoded.kind as ConnectorKind,
            );
            if (decoded.kind === "moodle_api") {
              assert(typeof decoded.api_token === "string" && decoded.api_token.length >= 8);
            }
          }
        }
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
  { managedFilesDir, desktopManifest }: { managedFilesDir?: string; desktopManifest?: boolean } = {},
) {
  fs.mkdirSync(root, { recursive: true, mode: 0o700 });
  assertBackupDirectory(root);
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
    const managedRevisions = new Map<string, number>();
    try {
      counts = Object.fromEntries(
        tables
          .filter((table) => !optionalTables.includes(table) || hasTable(snapshot, table))
          .map((table) => [
            table,
            snapshot.prepare("SELECT COUNT(*) AS n FROM " + table).get()!.n,
          ]),
      );
      if (hasTable(snapshot, "library_revisions") && hasTable(snapshot, "library_parts")) {
        const rows = snapshot.prepare(
          `SELECT DISTINCT r.sha256, r.byte_length
           FROM library_revisions r
           WHERE r.state='ready'
             AND NOT EXISTS (SELECT 1 FROM library_parts p WHERE p.revision_id=r.id)
           ORDER BY r.sha256`,
        ).all() as { sha256: string; byte_length: number }[];
        for (const row of rows) {
          assert(managedSha256Pattern.test(row.sha256), "Invalid managed PDF fingerprint");
          const expected = Number(row.byte_length);
          const previous = managedRevisions.get(row.sha256);
          assert(previous === undefined || previous === expected, "Conflicting managed PDF byte length");
          managedRevisions.set(row.sha256, expected);
        }
      }
    } finally {
      snapshot.close();
    }
    let managed_files: Record<string, number> | undefined;
    if (managedRevisions.size > 0) {
      const sourceFilesRoot = managedFilesDir ?? path.join(path.dirname(file), desktopFilesDirName);
      const sourceRootStat = fs.lstatSync(sourceFilesRoot);
      assert(sourceRootStat.isDirectory() && !sourceRootStat.isSymbolicLink(), "Managed files directory unavailable");
      const canonicalSourceRoot = fs.realpathSync(sourceFilesRoot);
      const targetFilesRoot = path.join(directory, desktopFilesDirName);
      fs.mkdirSync(targetFilesRoot, { mode: 0o700 });
      managed_files = {};
      for (const [sha256, expectedSize] of managedRevisions) {
        const shardName = sha256.slice(0, 2);
        const sourceShard = path.join(canonicalSourceRoot, shardName);
        const sourceShardStat = fs.lstatSync(sourceShard);
        assert(sourceShardStat.isDirectory() && !sourceShardStat.isSymbolicLink() && fs.realpathSync(sourceShard) === sourceShard);
        const sourcePath = path.join(sourceShard, `${sha256}.pdf`);
        const sourceStat = fs.lstatSync(sourcePath);
        assert(sourceStat.isFile() && !sourceStat.isSymbolicLink() && fs.realpathSync(sourcePath) === sourcePath);
        assert.equal(sourceStat.size, expectedSize, "Managed PDF size mismatch during backup");
        const targetShard = path.join(targetFilesRoot, shardName);
        fs.mkdirSync(targetShard, { recursive: true, mode: 0o700 });
        const targetPath = path.join(targetShard, `${sha256}.pdf`);
        const fd = fs.openSync(sourcePath, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0));
        let outFd: number | undefined;
        try {
          const opened = fs.fstatSync(fd);
          assert(opened.isFile() && opened.size === expectedSize && opened.ino === sourceStat.ino && opened.dev === sourceStat.dev);
          outFd = fs.openSync(targetPath, fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL | (fs.constants.O_NOFOLLOW ?? 0), 0o600);
          const digest = createHash("sha256");
          const chunk = Buffer.allocUnsafe(Math.min(1_048_576, expectedSize));
          let offset = 0;
          while (offset < expectedSize) {
            const read = fs.readSync(fd, chunk, 0, Math.min(chunk.length, expectedSize - offset), offset);
            assert(read > 0, "Managed PDF changed during backup");
            digest.update(chunk.subarray(0, read));
            let written = 0;
            while (written < read) {
              const n = fs.writeSync(outFd, chunk, written, read - written);
              assert(n > 0, "Short write during managed PDF backup");
              written += n;
            }
            offset += read;
          }
          assert.equal(digest.digest("hex"), sha256, "Managed PDF fingerprint mismatch during backup");
        } finally {
          if (outFd !== undefined) fs.closeSync(outFd);
          fs.closeSync(fd);
        }
        managed_files[sha256] = expectedSize;
      }
    }
    const secretsPath = path.join(directory, "secrets.json");
    fs.writeFileSync(secretsPath, JSON.stringify(secrets), { mode: 0o600 });
    const copiedSecrets = desktopManifest ? fs.readFileSync(secretsPath) : null;
    const manifest = {
      ...(copiedSecrets ? { manifest_version: 2, secrets_file: secretsFingerprint(copiedSecrets) } : {}),
      created_at: now.toISOString(),
      counts,
      sha256: await checksum(path.join(directory, "workspace.sqlite")),
      ...(managed_files ? { managed_files } : {}),
    };
    if (copiedSecrets) checkDesktopBackupSecrets(manifest, copiedSecrets);
    fs.writeFileSync(
      path.join(directory, "manifest.json"),
      JSON.stringify(manifest),
      { mode: 0o600 },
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
