import { closeSync, constants, fstatSync, lstatSync, mkdirSync, openSync, readSync, opendirSync, writeFileSync } from "node:fs";
import path from "node:path";

const minute = 60_000;
const hour = 60 * minute;
const day = 24 * hour;

const snapshotName = /^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}\.\d{3}Z$/;
const sha256 = /^[a-f0-9]{64}$/;
const requiredCounts = ["users","courses","sources","items","changes","preferences","sessions","api_tokens"];
const object = value => value !== null && typeof value === "object" && !Array.isArray(value);
const nonnegative = n => Number.isSafeInteger(n) && n >= 0;

function readRecordedManifest(folder, stamp) {
  // No snapshot payload is opened. These checks establish a recorded completion,
  // not current recoverability: only explicit restore/backup verification proves that.
  const parent=lstatSync(folder);
  if (!parent.isDirectory() || parent.isSymbolicLink()) throw Error("Unavailable snapshot directory");
  for (const name of ["workspace.sqlite", "secrets.json"]) {
    const stat = lstatSync(path.join(folder, name));
    if (!stat.isFile() || stat.size === 0) throw Error("Incomplete backup");
  }
  const manifest = path.join(folder, "manifest.json"), before = lstatSync(manifest);
  if (!before.isFile() || before.size < 1 || before.size > 1024 * 1024) throw Error("Unsupported backup manifest");
  const fd = openSync(manifest, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile() || stat.ino !== before.ino || stat.dev !== before.dev || stat.size !== before.size) throw Error("Changed manifest");
    const bytes = Buffer.alloc(stat.size);
    if (readSync(fd, bytes, 0, bytes.length, 0) !== bytes.length) throw Error("Incomplete manifest");
    const end = fstatSync(fd);
    if (end.size !== stat.size || end.mtimeMs !== stat.mtimeMs || end.ctimeMs !== stat.ctimeMs) throw Error("Changed manifest");
    const sameParent=lstatSync(folder);
    if (!sameParent.isDirectory() || sameParent.ino!==parent.ino || sameParent.dev!==parent.dev) throw Error("Changed snapshot directory");
    const m = JSON.parse(bytes.toString("utf8"));
    if (!object(m) || m.created_at !== stamp || typeof m.sha256 !== "string" || !sha256.test(m.sha256) ||
        !object(m.counts) || Object.keys(m.counts).length > 128 || !requiredCounts.every(k=>Object.hasOwn(m.counts,k)) ||
        !Object.values(m.counts).every(nonnegative) || (m.managed_files !== undefined && (!object(m.managed_files) ||
          Object.keys(m.managed_files).length > 10_000 || !Object.entries(m.managed_files).every(([h,n])=>sha256.test(h) && nonnegative(n) && n>0))))
      throw Error("Unsupported backup manifest");
  } finally { closeSync(fd); }
}

// At most 32 directory entries, eight timestamp candidates, one bounded manifest
// each; a conflicting entry blocks rotation in this pool, never any other pool.
function recordedHistory(dir, now) {
  if (!dir) return {latest:null, issue:null, future:null};
  const stream = opendirSync(dir, {bufferSize:8});
  let latest=null, issue=null, future=null, count=0, snaps=0;
  try {
    for(let entry; (entry=stream.readSync()); ) {
      if (++count>32) return {latest:null,issue:"history",future:null};
      if (!snapshotName.test(entry.name)) continue;
      if (++snaps>8) return {latest:null,issue:"history",future:null};
      const stamp=entry.name.replace(/T(\d{2})-(\d{2})-/, "T$1:$2:"), date=Date.parse(stamp);
      if (!entry.isDirectory() || !Number.isFinite(date) || new Date(date).toISOString()!==stamp) {issue??="history";continue;}
      if (date>now) {issue="clock";future=future===null?date:Math.min(future,date);continue;}
      try {
        readRecordedManifest(path.join(dir,entry.name), stamp);
        latest=latest===null?date:Math.max(latest,date);
      } catch {issue??="history";}
    }
  } finally {stream.closeSync();}
  return {latest,issue,future};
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
  const kinds = ["legacy","daily","manual"];
  const recorded = {legacy:null,daily:null,manual:null}, saved = {legacy:null,daily:null,manual:null};
  const issues = {legacy:null,daily:null,manual:null};
  let legacyClockBoundary=null;
  function refresh(kind, time) {
    try {
      const dir=kind==="legacy" ? (directoryPresent(directory)?directory:null) : pool(directory,kind,false);
      const h=recordedHistory(dir,time);
      recorded[kind]=h.latest;issues[kind]=h.issue;
      if(kind==="legacy")legacyClockBoundary=h.future;
    } catch { recorded[kind]=null;issues[kind]="history";if(kind==="legacy")legacyClockBoundary=null; }
  }
  function issue(kind,time) {
    return [recorded[kind],saved[kind]].some(t=>t!==null && t>time) ? "clock" : issues[kind];
  }
  const initial=now();
  for (const kind of kinds) refresh(kind,initial);
  let failed = false, nextDaily = recorded.daily===null ? 0 : recorded.daily+day;
  const pending = new Map();
  let tail = Promise.resolve(false), closed = false;

  function check(force = false) {
    const kind = force ? "manual" : "daily";
    if (closed) return Promise.resolve(false);
    if (pending.has(kind)) return pending.get(kind);
    const requested=now();
    if (legacyClockBoundary!==null && requested>=legacyClockBoundary) refresh("legacy",requested);
    // A backward wall-clock correction must not stretch a one-hour retry or
    // one-day schedule into years, even if no previous save completed.
    if (!force && !issue(kind,requested) && requested<nextDaily && nextDaily-requested<=day) return Promise.resolve(false);
    // Coalesce same-kind requests only: a user's manual request cannot claim a
    // scheduled daily copy as its own. Serialize writers and bound the queue to two.
    const operation = tail.then(async () => {
      if (closed) return false;
      const started = now();
      try {
        if (!(await db.prepare("SELECT 1 FROM users LIMIT 1").first())) return false;
        // Recheck before any rotation; a date that wasn't plausible at startup can
        // become valid after a corrected clock, or conflict with an existing entry.
        refresh(kind,started);
        if (issue(kind,started)) { failed=true;return false; }
        if (!force && recorded.daily!==null && started<recorded.daily+day) {
          nextDaily=recorded.daily+day;return false;
        }
        const dir = pool(directory, kind, true);
        // A finished/older timestamp is not evidence that this request saved current data.
        if ([saved[kind],recorded[kind]].some(t=>t!==null && started<=t)) throw Error("Backup time is not newer");
        await createBackup(database, dir, secrets, new Date(started), managedFilesDir ? { managedFilesDir } : undefined);
        saved[kind] = started;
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
      const time=now();
      const latest = (times) => {
        const valid=times.filter(t=>t!==null && t<=time);
        return valid.length ? Math.max(...valid) : null;
      };
      const last=latest([...Object.values(recorded),...Object.values(saved)]);
      return { desktop:true,heartbeat:iso(time),last_check:null,check_failed:false,backup_failed:failed,last_backup:iso(last),
        last_backup_origin:last===null?null:Object.values(saved).includes(last)?"verified_this_session":"recorded_on_disk",
        last_daily_backup:iso(latest([saved.daily,recorded.daily])),last_manual_backup:iso(latest([saved.manual,recorded.manual])),
        backup_history_issues:{daily:issue("daily",time),manual:issue("manual",time),legacy:issue("legacy",time)} };
    },
    async stop() { closed = true; clearInterval(timer); await tail; },
  };
}
