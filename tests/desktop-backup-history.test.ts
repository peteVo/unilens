import path from "node:path";
import os from "node:os";
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { expect, test } from "vitest";
import { startDesktopBackups } from "../apps/desktop/background.mjs";
import { openD1Database } from "../apps/desktop/d1-adapter.mjs";
import { createBackup, verifyBackup } from "../scripts/backup";

const day=86_400_000, iso=(t:number)=>new Date(t).toISOString(), label=(t:number)=>iso(t).replaceAll(":","-");
const secrets={SESSION_SECRET:"synthetic-history-test-".repeat(3),FEED_SECRET:"synthetic-feed-test-".repeat(3)};

test("restart never presents a folder name as verification; a future daily pool cannot prune or block manual, and a corrected clock resumes daily",async()=>{
  const tmp=await mkdtemp(path.join(os.tmpdir(),"unilens-history-clock-")),directory=path.join(tmp,"backups"),database=path.join(tmp,"db.sqlite");
  const db=openD1Database(database,{migrationsDir:path.resolve("migrations")});
  const present=Date.UTC(2030,0,10), future=Date.UTC(2099,0,10);let now=future;
  const start=()=>startDesktopBackups({db,database,directory,secrets,now:()=>now,createBackup});
  let job:ReturnType<typeof start>|undefined;
  try{
    await db.prepare("INSERT INTO users(id,email,password_hash,salt,created_at) VALUES('u','fixture@example.test','demo','demo',?)").bind(iso(present)).run();
    const legacy=present-2*day;
    await createBackup(database,directory,secrets,new Date(legacy));
    // Simulate an old copy with recorded completion but no currently usable payload:
    // restart may report that record, never a fresh verification. No real profile files.
    await writeFile(path.join(directory,label(legacy),"workspace.sqlite"),"synthetic changed payload");
    const empty=path.join(directory,label(present-day));await mkdir(empty);
    job=start();expect(await job.check()).toBe(true);
    for(let n=1;n<7;n++){now=future+n*day;expect(await job.check()).toBe(true);}
    const lastFuture=now, daily=path.join(directory,"daily");
    const snapshots=async()=>Promise.all((await readdir(daily)).filter(n=>/^\d/.test(n)).sort().map(async n=>
      ({name:n,manifest:await readFile(path.join(daily,n,"manifest.json"),"utf8")})));
    const before=await snapshots();expect(before).toHaveLength(7);
    await job.stop();now=present;job=start();
    expect(await job.check()).toBe(false);
    expect(job.status()).toMatchObject({last_backup:iso(legacy),last_backup_origin:"recorded_on_disk",last_daily_backup:null,
      backup_history_issues:{legacy:"history",daily:"clock",manual:null}});
    now++;expect(await job.check(true)).toBe(true);
    expect(job.status()).toMatchObject({last_manual_backup:iso(now),last_backup:iso(now),last_backup_origin:"verified_this_session",
      backup_history_issues:{legacy:"history",daily:"clock",manual:null}});
    expect(await job.check()).toBe(false);expect(await snapshots()).toEqual(before);
    expect((await verifyBackup(path.join(directory,"manual",label(now)))).counts.users).toBe(1);
    now=lastFuture+1;expect(await job.check()).toBe(false); // valid history, daily interval not yet due
    expect(job.status()).toMatchObject({last_daily_backup:iso(lastFuture),last_backup:iso(lastFuture),last_backup_origin:"recorded_on_disk",
      backup_history_issues:{daily:null,manual:null,legacy:"history"}});
    now=lastFuture+day;expect(await job.check()).toBe(true);
    expect(job.status()).toMatchObject({last_daily_backup:iso(now),last_backup_origin:"verified_this_session"});
    expect(await readdir(empty)).toEqual([]);expect(await readFile(path.join(directory,label(legacy),"workspace.sqlite"),"utf8")).toBe("synthetic changed payload");
  }finally{await job?.stop();db.close();await rm(tmp,{recursive:true,force:true});}
},30_000);

test("malformed, noncanonical or excessive restart history fails closed and never gets a success timestamp",async()=>{
  const tmp=await mkdtemp(path.join(os.tmpdir(),"unilens-history-bounds-")),directory=path.join(tmp,"backups"),now=Date.UTC(2030,6,1);
  const writes:string[]=[];
  const start=()=>startDesktopBackups({db:{prepare:()=>({first:async()=>true})},database:"synthetic",directory,secrets,now:()=>now,
    createBackup:async(_db,dir)=>{writes.push(path.basename(dir));}});
  let job:ReturnType<typeof start>|undefined;
  try{
    job=start();expect(await job.check()).toBe(true);await job.stop();writes.length=0;
    const daily=path.join(directory,"daily"), ambiguous=path.join(daily,"2030-02-31T00-00-00.000Z");
    const bad=path.join(daily,label(now-day));await mkdir(ambiguous);await mkdir(bad);
    const manifest={created_at:iso(now-day),sha256:"1".repeat(64),counts:{users:1,courses:0,sources:0,items:0,changes:0,preferences:0,sessions:0,api_tokens:0}};
    await writeFile(path.join(bad,"manifest.json"),JSON.stringify({...manifest,created_at:iso(now)}));
    await writeFile(path.join(bad,"workspace.sqlite"),"not read");await writeFile(path.join(bad,"secrets.json"),"not read");
    job=start();
    const blocked=async()=>{expect(await job!.check()).toBe(false);expect(writes).toEqual([]);
      expect(job!.status()).toMatchObject({last_backup:null,last_backup_origin:null,last_daily_backup:null,backup_history_issues:{daily:"history"}});};
    await blocked();await rm(ambiguous,{recursive:true});await blocked();
    await writeFile(path.join(bad,"manifest.json")," ".repeat(1024*1024+1));await blocked();
    await writeFile(path.join(bad,"manifest.json"),JSON.stringify(manifest));await rm(path.join(bad,"secrets.json"));await blocked();
    await writeFile(path.join(bad,"secrets.json"),"not read");
    for(let i=0;i<34;i++)await writeFile(path.join(daily,"unrelated-"+i),"keep");
    await blocked();expect(await readFile(path.join(daily,"unrelated-33"),"utf8")).toBe("keep");
  }finally{await job?.stop();await rm(tmp,{recursive:true,force:true});}
});

test("correcting a far-future clock cannot strand an ordinary retry when no backup previously succeeded",async()=>{
  const directory=await mkdtemp(path.join(os.tmpdir(),"unilens-history-retry-"));
  let now=Date.UTC(2099,0,1),attempts=0;
  const job=startDesktopBackups({db:{prepare:()=>({first:async()=>true})},database:"synthetic",directory,secrets,now:()=>now,
    createBackup:async()=>{if(++attempts===1)throw Error("temporary synthetic failure");}});
  try{
    expect(await job.check()).toBe(false);
    now=Date.UTC(2030,0,1);expect(await job.check()).toBe(true);
    expect(attempts).toBe(2);expect(job.status()).toMatchObject({last_daily_backup:iso(now),last_backup_origin:"verified_this_session"});
  }finally{await job.stop();await rm(directory,{recursive:true,force:true});}
});
