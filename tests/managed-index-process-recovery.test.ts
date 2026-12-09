import { spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { createRequire } from "node:module";
import { mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { openD1Database } from "../apps/desktop/d1-adapter.mjs";
import { createManagedFileStore } from "../apps/desktop/managed-files";
import { pageEvidence, putProjection } from "./fixtures/managed-projection-child";

type Stage = "in-statement" | "after-commit";
async function interruptOwnedChild(root:string, stage:Stage, nonce:string) {
  const child=spawn(process.execPath,[path.join(root,"child.mjs"),stage,nonce],{
    cwd:root,stdio:["ignore","pipe","ignore"],windowsHide:true,
    // The bundled child needs neither credentials, inherited NODE_OPTIONS, PATH nor preloads.
    env:{ ...Object.fromEntries(["SystemRoot","TMP","TEMP","TMPDIR"].flatMap(k=>process.env[k] ? [[k,process.env[k]!]] : [])),
      UNILENS_INDEX_TEST_TEMP:path.dirname(root) },
  });
  let seen="", requested=false, invalid=false;
  const stop=()=>{if(child.exitCode===null && child.signalCode===null) child.kill("SIGKILL");};
  const timer=setTimeout(()=>{invalid=true;stop();},15_000);
  try {
    await new Promise<void>((resolve,reject)=>{
      // Even a failed signal/spawn must reach close before removing the scratch directory.
      child.once("error",()=>{invalid=true;});
      child.stdout.on("data",(chunk:Buffer)=>{
        // One fixed, tiny checkpoint, never a PID. Kill only the ChildProcess we created.
        if (seen.length+chunk.length>32) {invalid=true;stop();return;}
        seen+=chunk.toString("ascii");
        if(seen===stage+"\n" && !requested) {requested=true;stop();}
        else if(!(stage+"\n").startsWith(seen)){invalid=true;stop();}
      });
      child.once("close",(code,signal)=>{
        // libuv can expose a Win32 termination as a nonzero exit code instead of a POSIX signal.
        // 81 through 89 are the fixture's own timeout/error codes, never successful interruption.
        const terminated = signal==="SIGKILL" ||
          (process.platform==="win32" && code!==null && code!==0 && (code<81 || code>89));
        if (!invalid && requested && child.killed && terminated) resolve();
        else reject(Error(`Synthetic checkpoint was not interrupted (marker=${requested}, stopped=${child.killed}, invalid=${invalid}, code=${code}, signal=${signal})`));
      });
    });
  } finally {clearTimeout(timer);}
}

test.each(["in-statement","after-commit"] as const)("recover a managed projection after the owned SQLite writer stops %s",async stage=>{
  const root=await realpath(await mkdtemp(path.join(os.tmpdir(),"unilens-index-crash-")));
  const nonce=randomBytes(16).toString("hex");
  const existing=(name:string)=>path.join(root,name);
  const open=()=>openD1Database(existing("fixture.sqlite"),{migrationsDir:path.resolve("migrations")});
  let db:ReturnType<typeof open>|undefined;
  try{
    await writeFile(existing("fixture-owner"),nonce,{mode:0o600,flag:"wx"});
    const fixture=fileURLToPath(new URL("./fixtures/managed-projection-child.ts",import.meta.url));
    // Use the desktop's existing locked bundler before spawn. Nothing is built/installed on the system.
    const { build }=createRequire(new URL("../apps/desktop/package.json",import.meta.url))("esbuild");
    await build({entryPoints:[fixture],outfile:existing("child.mjs"),platform:"node",format:"esm",bundle:true,logLevel:"silent"});
    const pdf=await readFile("tests/fixtures/translation-export.pdf"),sha=createHash("sha256").update(pdf).digest("hex");
    const store=createManagedFileStore(existing("files"),{maxTotalBytes:2*1024**2});
    await store.put(sha,pdf);
    db=open();
    await db.batch([
      db.prepare("INSERT INTO users(id,email,password_hash,salt,created_at) VALUES('fixture-owner','fixture@example.test','fixture','fixture','2030-01-01')"),
      db.prepare("INSERT INTO courses(id,user_id,name,code,color) VALUES('course','fixture-owner','Fixture','F','sage')"),
      db.prepare("INSERT INTO library_documents(id,user_id,course_id,name,created_at) VALUES('document','fixture-owner','course','Synthetic PDF','2030-01-01')"),
      db.prepare("INSERT INTO library_revisions(id,document_id,user_id,course_id,name,sha256,byte_length,page_count,created_at,state) VALUES('fixture-revision','document','fixture-owner','course','Synthetic PDF',?,?,3,'2030-01-01','ready')").bind(sha,pdf.length),
      // Count *committed* inserts/updates, not client attempts; audit entries share each statement's transaction.
      db.prepare("CREATE TABLE fixture_writes(kind TEXT NOT NULL)"),
      db.prepare("CREATE TRIGGER fixture_insert AFTER INSERT ON library_revision_text BEGIN INSERT INTO fixture_writes VALUES ('insert'); END"),
      db.prepare("CREATE TRIGGER fixture_update AFTER UPDATE ON library_revision_text BEGIN INSERT INTO fixture_writes VALUES ('update'); END"),
    ]);
    const revisions=()=>db!.prepare("SELECT * FROM library_revisions").all().then(r=>r.results);
    const projection=()=>db!.prepare("SELECT revision_id,pages,partial FROM library_revision_text").all().then(r=>r.results);
    const writes=()=>db!.prepare("SELECT kind FROM fixture_writes").all().then(r=>r.results);
    const before=await revisions();db.close();db=undefined;
    await interruptOwnedChild(root,stage,nonce);
    db=open();
    const complete=[{revision_id:"fixture-revision",pages:JSON.stringify(pageEvidence),partial:0}];
    expect(await projection()).toEqual(stage==="in-statement"?[]:complete);
    expect(await writes()).toEqual(stage==="in-statement"?[]:[{kind:"insert"}]);
    for(let i=0;i<2;i++) expect((await putProjection(db as unknown as D1Database)).status).toBe(200);
    db.close();db=open();
    expect(await projection()).toEqual(complete);expect(await writes()).toEqual([{kind:"insert"}]);
    expect(await revisions()).toEqual(before);
    expect((await db.prepare("PRAGMA foreign_key_check").all()).results).toEqual([]);
    expect(await db.prepare("PRAGMA integrity_check").first("integrity_check")).toBe("ok");
    expect(Buffer.from((await store.readRange(sha,0,pdf.length,pdf.length))!)).toEqual(pdf);
  }finally{db?.close();await rm(root,{recursive:true,force:true});}
},40_000);
