// Synthetic offline readiness only. This never installs or invokes a package, creates
// a production key, or opens a real workspace. Use independently checked fixture pins.
import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { copyFile, lstat, mkdir, mkdtemp, readFile, readdir, realpath, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { openD1Database } from "../../apps/desktop/d1-adapter.mjs";
import { desktopDatabaseName, desktopSecretsName } from "../../apps/desktop/legacy-storage";
import { createBackup } from "../../scripts/backup";
import { desktopUpdateReplayStore } from "../../scripts/desktop-update-replay";
import { prepareDesktopUpdate } from "../../scripts/prepare-desktop-update";

async function main([consent, target, source, digest, stagedFile, ...extra]: string[]) {
  assert.equal(consent, "--disposable-test-key-preflight");
  assert.equal(extra.length, 0);
  assert(target === "linux-deb-x64" || target === "windows-nsis-x64");
  assert(/^[a-f0-9]{40}$/.test(source) && /^[a-f0-9]{64}$/.test(digest));
  const filename = target === "linux-deb-x64"
    ? "unilens-desktop_0.2.1_amd64.deb" : "UniLens-0.2.1-windows-x64-setup.exe";
  assert(path.isAbsolute(stagedFile) && path.basename(stagedFile) === filename && stagedFile === await realpath(stagedFile));
  const asset = await lstat(stagedFile);
  assert(asset.isFile() && asset.size > 0 && asset.size <= 1024**3);
  const root = await mkdtemp(path.join(await realpath(os.tmpdir()), "unilens-test-key-preflight-"));
  const local = (...segments: string[]) => path.join(root, ...segments);
  let state: DatabaseSync | undefined;
  try {
    const currentMigrations = path.resolve("migrations"), older = local("original-migrations");
    await mkdir(older, {mode:0o700});
    const previous = (await readdir(currentMigrations)).filter(name => name.endsWith(".sql") && name < "0029");
    assert(previous.length > 0);
    for (const name of previous) await copyFile(path.join(currentMigrations,name),path.join(older,name));
    const course = { id: "c-test-key", user_id: "u-test-key", name: "Synthetic pre-update coursework" };
    const email = "offline-update@example.test";
    const secrets = { SESSION_SECRET: "fixture-session-key-".repeat(3), FEED_SECRET: "fixture-feed-key-".repeat(3) };
    const database = local("profile",desktopDatabaseName);
    const fixture = openD1Database(database,{migrationsDir:older});
    const now = Math.floor(Date.now()/1000)*1000;
    try {
      await fixture.batch([
        fixture.prepare("INSERT INTO users(id,email,password_hash,salt,created_at) VALUES (?,?, 'fixture','fixture',?)").bind(course.user_id,email,new Date(now).toISOString()),
        fixture.prepare("INSERT INTO courses(id,user_id,name,code,color) VALUES (?,?,?,'SYN','sage')").bind(course.id,course.user_id,course.name),
      ]);
      await createBackup(database,local("backups"),secrets,new Date(now));
    } finally { fixture.close(); }
    const [backup, ...duplicates] = await readdir(local("backups"));
    assert(backup && duplicates.length === 0);
    const backupDirectory = local("backups",backup);
    const manifestPath = path.join(backupDirectory,"manifest.json");
    const dbPath = path.join(backupDirectory,"workspace.sqlite");
    const before = await readFile(manifestPath), beforeDb = createHash("sha256").update(await readFile(dbPath)).digest("hex");
    const keys = generateKeyPairSync("ed25519");
    const metadata = Buffer.from(JSON.stringify({ format:"org.unilens.desktop/update-v1", channel:"beta", sequence:1,
      issued_at:new Date(now-1000).toISOString(), expires_at:new Date(now+3600000).toISOString(),
      release:{application:"org.unilens.desktop",version:"0.2.1",commit:source,
        artifacts:[{target,filename,bytes:asset.size,sha256:digest}]} }));
    state = new DatabaseSync(local("acceptance.sqlite"));
    const replay = desktopUpdateReplayStore(state);
    const result = await prepareDesktopUpdate({consent:true,backupDirectory,migrationsDir:currentMigrations,replay,
      candidate:{metadata,signature:sign(null,metadata,keys.privateKey),stagedFile,
        trust:{publicKey:keys.publicKey,channel:"beta",target,currentVersion:"0.2.0",now:()=>now}},
      async confirmRecoveredCopy(workspace) {
        const snapshot = new DatabaseSync(path.join(workspace,desktopDatabaseName),{readOnly:true});
        try {
          const rows = snapshot.prepare("SELECT id,user_id,name FROM courses").all();
          assert.deepEqual(rows.map(row=>({...row})),[course]);
          assert.equal(snapshot.prepare("SELECT email FROM users WHERE id=?").get(course.user_id)?.email,email);
          assert.deepEqual(JSON.parse(await readFile(path.join(workspace,desktopSecretsName),"utf8")),secrets);
          return true;
        } finally { snapshot.close(); }
      },
    });
    assert.deepEqual(result,{status:"prepared",sequence:1,installAuthorized:false});
    assert.equal(replay.read("beta",target)?.digest,createHash("sha256").update(metadata).digest("hex"));
    assert.deepEqual(await readFile(manifestPath),before);
    assert.equal(createHash("sha256").update(await readFile(dbPath)).digest("hex"),beforeDb);
    console.log(JSON.stringify({target,source,digest,status:result.status,installAuthorized:false,
      scope:"Synthetic offline readiness with an ephemeral test key; not installer execution, release signing or user-data recovery."}));
  } finally {
    state?.close();
    await rm(root,{recursive:true,force:true,maxRetries:3});
  }
}

main(process.argv.slice(2)).catch(() => {
  console.error("Synthetic staged-update preflight did not pass. Check consent, exact fixture pins and recovery.");
  process.exitCode = 1;
});
