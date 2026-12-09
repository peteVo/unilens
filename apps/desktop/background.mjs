import { closeSync, constants, fstatSync, lstatSync, mkdirSync, openSync, readSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const minute = 60_000;
const hour = 60 * minute;
const day = 24 * hour;

function latestBackup(directory) {
  try {
    const latest = readdirSync(directory, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && /^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}\.\d{3}Z$/.test(entry.name))
      .map((entry) => entry.name).sort().at(-1);
    if (!latest) return null;
    const date = Date.parse(latest.replace(/T(\d{2})-(\d{2})-/, "T$1:$2:"));
    return Number.isFinite(date) ? date : null;
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    return null;
  }
}

// The old flat root is read-only here. Only a directory created and marked for this
// purpose may ever be passed to createBackup, whose ordinary retention prunes snapshots.
function directoryPresent(dir) {
  const stat = lstatSync(dir, { throwIfNoEntry: false });
  if (!stat) return false;
  if (!stat.isDirectory() || stat.isSymbolicLink()) throw Error("Unavailable backup directory");
  return true;
}
function pool(root, kind, create) {
  if (!directoryPresent(root)) {
    if (!create) return null;
    mkdirSync(root, { recursive: true, mode: 0o700 });
    if (!directoryPresent(root)) throw Error("Unavailable backup root");
  }
  const dir = path.join(root, kind), marker = path.join(dir, ".unilens-backup-pool");
  const signature = "UniLens desktop backup pool v1: " + kind + "\n";
  if (!directoryPresent(dir)) {
    if (!create) return null;
    mkdirSync(dir, { mode: 0o700 });
    writeFileSync(marker, signature, { flag: "wx", mode: 0o600 });
  }
  const stat = lstatSync(marker);
  if (!stat.isFile() || stat.size !== signature.length) throw Error("Unrecognized backup pool");
  const fd = openSync(marker, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
  try {
    const opened = fstatSync(fd);
    const bytes = Buffer.alloc(signature.length + 1);
    if (!opened.isFile() || opened.size !== stat.size || opened.dev !== stat.dev || opened.ino !== stat.ino ||
        readSync(fd, bytes, 0, bytes.length, 0) !== signature.length || bytes.toString("utf8", 0, signature.length) !== signature) throw Error("Unrecognized backup pool");
  } finally { closeSync(fd); }
  return dir;
}
export function startDesktopBackups({ db, database, directory, secrets, createBackup, managedFilesDir, now = Date.now }) {
  const last = { legacy: null, daily: null, manual: null };
  let failed = false;
  try { if (directoryPresent(directory)) last.legacy = latestBackup(directory); } catch { failed = true; }
  for (const kind of ["daily", "manual"]) {
    try {
      const dir = pool(directory, kind, false);
      if (dir) last[kind] = latestBackup(dir);
    } catch { failed = true; }
  }
  let nextDaily = last.daily !== null && last.daily <= now() ? last.daily + day : 0;
  const pending = new Map();
  let tail = Promise.resolve(false), closed = false;

  function check(force = false) {
    const kind = force ? "manual" : "daily";
    if (closed) return Promise.resolve(false);
    if (pending.has(kind)) return pending.get(kind);
    if (!force && now() < nextDaily) return Promise.resolve(false);
    // Coalesce same-kind requests only: a user's manual request cannot claim a
    // scheduled daily copy as its own. Serialize writers and bound the queue to two.
    const operation = tail.then(async () => {
      if (closed) return false;
      const started = now();
      try {
        if (!(await db.prepare("SELECT 1 FROM users LIMIT 1").first())) return false;
        const dir = pool(directory, kind, true);
        // A finished/older timestamp is not evidence that this request saved current data.
        if (last[kind] !== null && started <= last[kind]) throw Error("Backup time is not newer");
        await createBackup(database, dir, secrets, new Date(started), managedFilesDir ? { managedFilesDir } : undefined);
        last[kind] = started;
        if (!force) nextDaily = started + day;
        failed = false;
        return true;
      } catch {
        if (!force) nextDaily = started + hour;
        failed = true;
        return false;
      }
    }).finally(() => { pending.delete(kind); });
    tail = operation;
    pending.set(kind, operation);
    return operation;
  }
  const timer = setInterval(check, minute);
  timer.unref();
  void check();
  const iso = time => time === null ? null : new Date(time).toISOString();
  return {
    check,
    status: () => {
      const reported = Object.values(last).filter(time => time !== null);
      return { desktop: true, heartbeat: iso(now()), last_check: null, check_failed: false,
        last_backup: iso(reported.length ? Math.max(...reported) : null), backup_failed: failed,
        last_daily_backup: iso(last.daily), last_manual_backup: iso(last.manual) };
    },
    async stop() { closed = true; clearInterval(timer); await tail; },
  };
}
