import { test } from "node:test";
import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import { manualBackupObservation, verifiedBackupLocation } from "../../apps/desktop/smoke-backup-selection.mjs";

test("resolves the exact manual checkpoint without accidentally picking a newer daily snapshot",()=>{
  const profile=path.join(os.tmpdir(),"synthetic-only");
  const earlier="2030-01-01T12:15:00.000Z",later="2030-01-02T00:00:00.000Z";
  const newest={desktop:true,backup_failed:false,last_backup:later,last_daily_backup:later,last_manual_backup:earlier};
  const observation=manualBackupObservation(newest);
  assert.deepEqual(observation,{iso:earlier,pool:"manual"});
  assert.equal(verifiedBackupLocation(profile,observation).source,path.join(profile,"backups","manual","2030-01-01T12-15-00.000Z"));
  const old=manualBackupObservation({desktop:true,backup_failed:false,last_backup:later});
  assert.equal(verifiedBackupLocation(profile,old).source,path.join(profile,"backups","2030-01-02T00-00-00.000Z"));
  for (const status of [{...newest,last_manual_backup:null},{...newest,last_manual_backup:"../x"},
    {desktop:true,backup_failed:true,last_backup:later},{...newest,last_manual_backup:"2030-02-31T00:00:00.000Z"}])
    assert.throws(()=>manualBackupObservation(status));
  assert.throws(()=>verifiedBackupLocation(profile,{pool:"../external",iso:earlier}));
});
