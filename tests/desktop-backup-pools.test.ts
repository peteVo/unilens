import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { expect, test } from "vitest";
import { startDesktopBackups } from "../apps/desktop/background.mjs";
import { openD1Database } from "../apps/desktop/d1-adapter.mjs";
import { createBackup, verifyBackup } from "../scripts/backup";

const DAY=86_400_000, stamp=(ms:number)=>new Date(ms).toISOString(), name=(ms:number)=>stamp(ms).replaceAll(":","-");
const list=async(dir:string)=>(await readdir(dir)).filter(n=>/^\d{4}-/.test(n)).sort();
const secrets={SESSION_SECRET:"synthetic-session".repeat(3), FEED_SECRET:"synthetic-feed".repeat(3)};

test("eight manual saves on one day preserve seven restorable daily points, the legacy pool and the daily cadence across restart",async()=>{
  const tmp=await mkdtemp(path.join(os.tmpdir(),"unilens-backup-pools-")), directory=path.join(tmp,"backups"), database=path.join(tmp,"fixture.sqlite");
  const db=openD1Database(database,{migrationsDir:path.resolve("migrations")});
  const day0=Date.UTC(2030,0,10), legacy=day0-DAY;let now=day0;
  const failures:string[]=[], managedFilesDir=path.join(tmp,"test-managed");
  const start=()=>startDesktopBackups({db,database,directory,secrets,managedFilesDir,now:()=>now,
    createBackup:async(...args:Parameters<typeof createBackup>)=>{
      try{return await createBackup(...args);}
      catch(error){failures.push(error instanceof Error ? error.message : "unknown");throw error;}
    }});
  let job:ReturnType<typeof startDesktopBackups>|undefined;
  const record=async(label:string)=>{await db.prepare("UPDATE courses SET name=? WHERE id='example'").bind(label).run();};
  async function restored(snapshot:string){
    await verifyBackup(snapshot);
    const held=new DatabaseSync(path.join(snapshot,"workspace.sqlite"),{readOnly:true});
    try{return held.prepare("SELECT name FROM courses WHERE id='example'").get()?.name;}
    finally{held.close();}
  }
  try{
    await db.batch([db.prepare("INSERT INTO users(id,email,password_hash,salt,created_at) VALUES('u','pool@example.test','demo','demo',?)").bind(stamp(legacy)),
      db.prepare("INSERT INTO courses(id,user_id,name,code,color) VALUES('example','u','legacy','TEST','sage')")]);
    await createBackup(database,directory,secrets,new Date(legacy));
    const legacyDir=path.join(directory,name(legacy)), legacyManifest=await readFile(path.join(legacyDir,"manifest.json"));
    const daily=path.join(directory,"daily"), manual=path.join(directory,"manual");
    await record("day 0");job=start();
    for(let i=0;i<7;i++){
      now=day0+i*DAY;if(i)await record("day "+i);expect(await job.check()).toBe(true);
    }
    const seventh=now;
    for(let i=1;i<=8;i++){
      now=seventh+i*60_000;await record("manual "+i);expect(await job.check(true)).toBe(true);
    }
    // Pre-split code prunes all earlier daily points and the legacy folder here.
    expect(await list(directory)).toEqual([name(legacy)]);
    expect(await restored(legacyDir)).toBe("legacy");expect(await readFile(path.join(legacyDir,"manifest.json"))).toEqual(legacyManifest);
    expect(await list(daily)).toEqual(Array.from({length:7},(_,i)=>name(day0+i*DAY)));
    for(let i=0;i<7;i++)expect(await restored(path.join(daily,name(day0+i*DAY)))).toBe("day "+i);
    const manualNames=await list(manual);expect(manualNames).toEqual(Array.from({length:7},(_,i)=>name(seventh+(i+2)*60_000)));
    expect(await restored(path.join(manual,manualNames.at(-1)!))).toBe("manual 8");
    const manualTime=now;await job.stop();job=start();
    expect(await job.check()).toBe(false);
    expect(job.status()).toMatchObject({last_daily_backup:stamp(seventh),last_manual_backup:stamp(manualTime),last_backup:stamp(manualTime)});
    // A distinct completed request at the identical wall-clock instant is not a new save.
    await record("not yet saved");expect(await job.check(true)).toBe(false);
    expect(await restored(path.join(manual,name(manualTime)))).toBe("manual 8");
    // The real writer has already staged the DB and copied this referenced file
    // when its final content hash rejects the synthetic same-size changed bytes.
    const pdf=Buffer.from("%PDF-1.4\nsynthetic backup test\n%%EOF"), hash=createHash("sha256").update(pdf).digest("hex");
    const shard=path.join(managedFilesDir,hash.slice(0,2)), sourceFile=path.join(shard,hash+".pdf");
    await mkdir(shard,{recursive:true});
    const changed=Buffer.from(pdf);changed[10]^=1;await writeFile(sourceFile,changed);
    await db.batch([
      db.prepare("INSERT INTO library_documents(id,user_id,course_id,name,created_at) VALUES('doc','u','example','Test',?)").bind(stamp(now)),
      db.prepare("INSERT INTO library_revisions(id,document_id,user_id,course_id,name,sha256,byte_length,page_count,created_at,state) VALUES('rev','doc','u','example','Test',?,?,1,?,'ready')").bind(hash,pdf.length,stamp(now)),
    ]);
    const unrelated=path.join(manual,".pending-unrelated-fixture");
    await mkdir(unrelated);await writeFile(path.join(unrelated,"keep.txt"),"keep");
    async function snapshots(pool:string){
      return Promise.all((await list(pool)).map(async id=>({id,manifest:await readFile(path.join(pool,id,"manifest.json"))})));
    }
    const beforeDaily=await snapshots(daily),beforeManual=await snapshots(manual),entries=(await readdir(manual)).sort();
    now=seventh+DAY-1;expect(await job.check(true)).toBe(false);
    expect(failures).toHaveLength(1);expect(failures[0]).toContain("Managed PDF fingerprint mismatch during backup");
    expect(job.status()).toMatchObject({backup_failed:true,last_daily_backup:stamp(seventh),last_manual_backup:stamp(manualTime),last_backup:stamp(manualTime)});
    expect((await readdir(manual)).sort()).toEqual(entries);expect(await readFile(path.join(unrelated,"keep.txt"),"utf8")).toBe("keep");
    expect(await snapshots(manual)).toEqual(beforeManual);expect(await snapshots(daily)).toEqual(beforeDaily);
    expect(await restored(path.join(manual,name(manualTime)))).toBe("manual 8");
    expect(await restored(path.join(daily,name(seventh)))).toBe("day 6");
    // Fix only our synthetic source. The original daily deadline is still due.
    await writeFile(sourceFile,pdf);now++;await record("next daily");expect(await job.check()).toBe(true);
    expect((await verifyBackup(path.join(daily,name(now)))).managed_files).toEqual({[hash]:pdf.length});
    expect(job.status()).toMatchObject({last_daily_backup:stamp(now),last_manual_backup:stamp(manualTime),last_backup:stamp(now),backup_failed:false});
    expect(await restored(path.join(daily,name(now)))).toBe("next daily");
    expect(await readFile(path.join(legacyDir,"manifest.json"))).toEqual(legacyManifest);
  }finally{await job?.stop();db.close();await rm(tmp,{recursive:true,force:true});}
},30_000);

test("a concurrent manual request waits for a distinct result; same-kind calls coalesce, including failures",async()=>{
  const tmp=await mkdtemp(path.join(os.tmpdir(),"unilens-pool-handoff-"));
  let release!:()=>void,entered!:()=>void;
  const held=new Promise<void>(r=>release=r),started=new Promise<void>(r=>entered=r);
  const kinds:string[]=[];
  const job=startDesktopBackups({db:{prepare:()=>({first:async()=>({present:1})})},secrets,database:"unused",directory:path.join(tmp,"backups"),
    now:()=>Date.UTC(2030,0,10),
    createBackup:async(_db,dir)=>{
      const kind=path.basename(dir);kinds.push(kind);
      if(kind==="daily"){entered();await held;} else throw Error("synthetic manual failure");
    }});
  try{
    const daily=job.check();await started;
    const one=job.check(true),two=job.check(true);expect(two).toBe(one);expect(kinds).toEqual(["daily"]);
    release();expect(await daily).toBe(true);expect(await one).toBe(false);expect(kinds).toEqual(["daily","manual"]);
    expect(job.status()).toMatchObject({backup_failed:true,last_daily_backup:stamp(Date.UTC(2030,0,10)),last_manual_backup:null});
    await job.stop();expect(await job.check(true)).toBe(false);
  }finally{release();await job.stop();await rm(tmp,{recursive:true,force:true});}
});

test("never adopt or rotate an existing unmarked manual folder; daily pool can still operate",async()=>{
  const tmp=await mkdtemp(path.join(os.tmpdir(),"unilens-pool-collision-"));
  const root=path.join(tmp,"backups"), now=Date.UTC(2030,0,10), legacyManual=path.join(root,"manual",name(now-DAY));
  await mkdir(legacyManual,{recursive:true});await writeFile(path.join(legacyManual,"preserve.txt"),"synthetic");
  const writes:string[]=[];
  const job=startDesktopBackups({db:{prepare:()=>({first:async()=>({present:1})})},secrets,database:"unused",directory:root,now:()=>now,
    createBackup:async(_db,dir)=>{writes.push(path.basename(dir));}});
  try{
    expect(await job.check()).toBe(true);expect(await job.check(true)).toBe(false);expect(writes).toEqual(["daily"]);
    expect(job.status()).toMatchObject({backup_failed:true,last_manual_backup:null});
    expect(await readdir(path.join(root,"manual"))).toEqual([name(now-DAY)]);
    expect(await readFile(path.join(legacyManual,"preserve.txt"),"utf8")).toBe("synthetic");
  }finally{await job.stop();await rm(tmp,{recursive:true,force:true});}
});
