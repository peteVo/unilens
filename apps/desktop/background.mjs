import { readdirSync } from "node:fs";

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

export function startDesktopBackups({ db, database, directory, secrets, createBackup, managedFilesDir, now = Date.now }) {
  let lastBackup = null;
  let failed = false;
  try {
    lastBackup = latestBackup(directory);
  } catch {
    failed = true;
  }
  let nextAttempt = lastBackup !== null && lastBackup <= now() ? lastBackup + day : 0;
  let running;
  let closed = false;

  function check(force = false) {
    if (running) return running;
    if (closed || (!force && now() < nextAttempt)) return Promise.resolve(false);
    running = (async () => {
      const started = now();
      try {
        if (!(await db.prepare("SELECT 1 FROM users LIMIT 1").first())) return false;
        if (lastBackup === started) return true;
        await createBackup(
          database,
          directory,
          secrets,
          new Date(started),
          managedFilesDir ? { managedFilesDir } : undefined,
        );
        lastBackup = started;
        nextAttempt = started + day;
        failed = false;
        return true;
      } catch {
        nextAttempt = started + hour;
        failed = true;
        return false;
      }
    })().finally(() => { running = undefined; });
    return running;
  }
  const timer = setInterval(check, minute);
  timer.unref();
  void check();
  return {
    check,
    status: () => ({
      desktop: true,
      heartbeat: new Date(now()).toISOString(),
      last_check: null,
      check_failed: false,
      last_backup: lastBackup === null ? null : new Date(lastBackup).toISOString(),
      backup_failed: failed,
    }),
    async stop() {
      closed = true;
      clearInterval(timer);
      await running;
    },
  };
}
