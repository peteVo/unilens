import { createHash } from "node:crypto";
import { createWriteStream, constants } from "node:fs";
import { lstat, mkdir, mkdtemp, open, readFile, readdir, realpath, rename, rm } from "node:fs/promises";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { pipeline } from "node:stream/promises";
import { assertBackupDirectory, checkDesktopBackupSecrets, verifyBackup } from "../../scripts/backup";
import { openD1Database } from "./d1-adapter.mjs";
import { databaseSizeOrZero, desktopFilesDirName, managedSha256Pattern } from "./managed-files";

const defaultImportLimit = 2 * 1024 ** 3;
export const desktopDatabaseName = "unilens.db";
export const desktopSecretsName = "local-secrets.json";

export function parseDesktopSecrets(value: unknown) {
  if (!value || typeof value !== "object") throw new Error("Invalid workspace secrets");
  const { SESSION_SECRET, FEED_SECRET } = value as Record<string, unknown>;
  if (typeof SESSION_SECRET !== "string" || SESSION_SECRET.length < 32 ||
      typeof FEED_SECRET !== "string" || FEED_SECRET.length < 32 || SESSION_SECRET === FEED_SECRET)
    throw new Error("Invalid workspace secrets");
  return { SESSION_SECRET, FEED_SECRET };
}

async function copyBounded(source: string, destination: string, maxBytes: number, exactBytes?: number) {
  const entry = await lstat(source);
  if (!entry.isFile() || !entry.size || entry.size > maxBytes ||
      (exactBytes !== undefined && entry.size !== exactBytes))
    throw new Error("A backup file is unavailable or exceeds its import limit");
  const sourceFile = await open(source, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  try {
    const opened = await sourceFile.stat();
    if (!opened.isFile() || opened.size !== entry.size || opened.ino !== entry.ino || opened.dev !== entry.dev)
      throw new Error("A backup file changed during import");
    const stream = sourceFile.createReadStream({ end: maxBytes, autoClose: false });
    await pipeline(stream, createWriteStream(destination, { flags: "wx", mode: 0o600 }));
    if (stream.bytesRead !== entry.size) throw new Error("A backup file changed during import");
    return entry.size;
  } finally {
    await sourceFile.close();
  }
}

async function copyManagedBackupFiles(
  source: string,
  pending: string,
  managedFiles: unknown,
  remainingBytes: number,
) {
  if (!managedFiles || typeof managedFiles !== "object" || Array.isArray(managedFiles))
    throw new Error("Invalid managed_files backup manifest");
  const entries = Object.entries(managedFiles as Record<string, unknown>);
  let totalManaged = 0;
  for (const [sha256, size] of entries) {
    if (!managedSha256Pattern.test(sha256) || !Number.isSafeInteger(size) || (size as number) < 1)
      throw new Error("Invalid managed_files backup manifest");
    totalManaged += size as number;
    if (totalManaged > remainingBytes)
      throw new Error("A backup file is unavailable or exceeds its import limit");
  }
  const sourceFilesRoot = path.join(source, desktopFilesDirName);
  const rootStat = await lstat(sourceFilesRoot);
  if (!rootStat.isDirectory() || rootStat.isSymbolicLink())
    throw new Error("A backup file is unavailable or exceeds its import limit");
  const canonicalSourceRoot = await realpath(sourceFilesRoot);
  const pendingFilesRoot = path.join(pending, desktopFilesDirName);
  await mkdir(pendingFilesRoot, { mode: 0o700 });
  for (const [sha256, size] of entries) {
    const expected = size as number;
    const shardName = sha256.slice(0, 2);
    const sourceShard = path.join(canonicalSourceRoot, shardName);
    const shardStat = await lstat(sourceShard);
    if (!shardStat.isDirectory() || shardStat.isSymbolicLink() || await realpath(sourceShard) !== sourceShard)
      throw new Error("A backup file is unavailable or exceeds its import limit");
    const sourceFile = path.join(sourceShard, `${sha256}.pdf`);
    if (await realpath(sourceFile) !== sourceFile)
      throw new Error("A backup file is unavailable or exceeds its import limit");
    const pendingShard = path.join(pendingFilesRoot, shardName);
    await mkdir(pendingShard, { recursive: true, mode: 0o700 });
    await copyBounded(sourceFile, path.join(pendingShard, `${sha256}.pdf`), expected, expected);
  }
  return totalManaged;
}

async function requireUnusedDestination(destination: string) {
  try {
    await lstat(destination);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
    throw error;
  }
  throw new Error("Import requires a new desktop workspace");
}

async function checkLegacySchema(snapshot: string, migrationsDir: string) {
  const actual = new DatabaseSync(snapshot, { readOnly: true });
  const expected = new DatabaseSync(":memory:");
  try {
    actual.exec("PRAGMA trusted_schema=OFF");
    const files = (await readdir(migrationsDir)).filter((file) => file.endsWith(".sql")).sort();
    const history = actual.prepare("SELECT name FROM d1_migrations ORDER BY name").all();
    if (!history.length || history.some(({ name }, index) => name !== files[index]))
      throw new Error("The backup has an unsupported migration history");
    for (const migration of files.slice(0, history.length))
      expected.exec(await readFile(path.join(migrationsDir, migration), "utf8"));

    const schema = "SELECT type,name,tbl_name,sql FROM sqlite_schema WHERE sql IS NOT NULL AND name NOT GLOB 'sqlite_*' ORDER BY type,name";
    const metadata = new Map([
      ["d1_migrations", [
        'CREATE TABLE "d1_migrations"(id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT UNIQUE,applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL)',
        "CREATE TABLE d1_migrations (name TEXT PRIMARY KEY NOT NULL, applied_at TEXT NOT NULL)",
      ]],
      ["_cf_METADATA", ["CREATE TABLE _cf_METADATA (key INTEGER PRIMARY KEY, value BLOB)"]],
    ]);
    const ordinary = actual.prepare(schema).all().filter((entry) => {
      const definitions = entry.type === "table" ? metadata.get(String(entry.name)) : undefined;
      if (!definitions) return true;
      const normalized = (sql: string) => sql.replace(/\s+/g, "");
      if (!definitions.some((definition) => normalized(definition) === normalized(String(entry.sql))))
        throw new Error("The backup contains unsupported migration metadata");
      return false;
    });
    const normalizeText = (records: typeof ordinary) => records.map((entry) => ({
      ...entry, sql: String(entry.sql).replace(/\r\n/g, "\n"),
    }));
    if (JSON.stringify(normalizeText(ordinary)) !== JSON.stringify(normalizeText(expected.prepare(schema).all())))
      throw new Error("The backup schema does not match the recorded migrations");
  } finally {
    expected.close();
    actual.close();
  }
}

/** Import an explicitly selected full backup into an unused workspace as one directory rename. */
export async function importLegacyWorkspace(
  source: string,
  destination: string,
  { migrationsDir, maxDatabaseBytes = defaultImportLimit, expectedManifestDigest }: {
    migrationsDir: string; maxDatabaseBytes?: number; expectedManifestDigest?: string;
  },
) {
  if (!Number.isSafeInteger(maxDatabaseBytes) || maxDatabaseBytes < 1)
    throw new RangeError("Invalid database import limit");
  assertBackupDirectory(source);
  const target = path.resolve(destination);
  await requireUnusedDestination(target);
  const parent = path.dirname(target);
  await mkdir(parent, { recursive: true, mode: 0o700 });
  const pending = await mkdtemp(path.join(parent, ".workspace-import-"));
  try {
    await copyBounded(path.join(source, "manifest.json"), path.join(pending, "manifest.json"), 2 * 1024 * 1024);
    const manifestBytes = await readFile(path.join(pending, "manifest.json"));
    if (expectedManifestDigest !== undefined && createHash("sha256").update(manifestBytes).digest("hex") !== expectedManifestDigest)
      throw new Error("The backup manifest changed after confirmation");
    await copyBounded(path.join(source, "secrets.json"), path.join(pending, "secrets.json"), 8 * 1024);
    const rawManifest = JSON.parse(manifestBytes.toString("utf8")) as {
      managed_files?: unknown;
    };
    const secretsBytes = await readFile(path.join(pending, "secrets.json"));
    checkDesktopBackupSecrets(rawManifest, secretsBytes);
    parseDesktopSecrets(JSON.parse(secretsBytes.toString("utf8")));
    const dbBytes = await copyBounded(path.join(source, "workspace.sqlite"), path.join(pending, "workspace.sqlite"), maxDatabaseBytes);
    const managedBytes = rawManifest.managed_files !== undefined
      ? await copyManagedBackupFiles(source, pending, rawManifest.managed_files, maxDatabaseBytes - dbBytes)
      : 0;
    const snapshot = path.join(pending, "workspace.sqlite");
    await checkLegacySchema(snapshot, migrationsDir);
    const manifest = await verifyBackup(pending);
    const database = path.join(pending, desktopDatabaseName);
    await rename(snapshot, database);
    await rename(path.join(pending, "secrets.json"), path.join(pending, desktopSecretsName));
    const remainingForDb = maxDatabaseBytes - managedBytes;
    if (remainingForDb < 4096) throw new Error("A backup file is unavailable or exceeds its import limit");
    openD1Database(database, { migrationsDir, maxDatabaseBytes: remainingForDb }).close();
    if (databaseSizeOrZero(database) + managedBytes > maxDatabaseBytes)
      throw new Error("A backup file is unavailable or exceeds its import limit");
    await rm(path.join(pending, "manifest.json"));
    await requireUnusedDestination(target);
    await rename(pending, target);
    return { created_at: manifest.created_at, counts: manifest.counts };
  } finally {
    await rm(pending, { recursive: true, force: true });
  }
}
