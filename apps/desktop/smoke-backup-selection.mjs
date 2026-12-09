// Disposable smoke/rehearsal helper. Never search for backups or consume a path from the app.
import assert from "node:assert/strict";
import path from "node:path";

export function manualBackupObservation(status) {
  assert.ok(status?.desktop === true);
  // New builds expose a separate manual observation. A missing/failed manual copy is never
  // replaced by a successful daily one. Old builds only have the shared observation.
  const pool = Object.hasOwn(status,"last_manual_backup") ? "manual" : "legacy";
  if (pool === "legacy") assert.equal(status.backup_failed,false);
  const iso = pool === "manual" ? status.last_manual_backup : status.last_backup;
  assert.match(iso,/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
  assert.equal(new Date(iso).toISOString(),iso);
  return {pool,iso};
}

export function verifiedBackupLocation(profile, {pool,iso}) {
  assert.ok(path.isAbsolute(profile) && (pool === "manual" || pool === "daily" || pool === "legacy"));
  assert.match(iso,/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
  assert.equal(new Date(iso).toISOString(),iso);
  const root = path.join(profile,"backups");
  const parent = pool === "legacy" ? root : path.join(root,pool);
  return {root,parent,source:path.join(parent,iso.replaceAll(":","-"))};
}
