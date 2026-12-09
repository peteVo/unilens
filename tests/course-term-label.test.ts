import { randomBytes } from "node:crypto";
import { copyFile, mkdir, mkdtemp, readdir, rm } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { expect, test } from "vitest";
import { app } from "../apps/api/index";
import { openD1Database } from "../apps/desktop/d1-adapter.mjs";
import { desktopDatabaseName, importLegacyWorkspace } from "../apps/desktop/legacy-storage";
import { createBackup, verifyBackup } from "../scripts/backup";
import type { Snapshot } from "../packages/core/index";

const migrationsDir=path.resolve("migrations"), origin="http://127.0.0.1:39126";
const secrets={SESSION_SECRET:randomBytes(32).toString("hex"),FEED_SECRET:randomBytes(32).toString("hex")};
function client(db:ReturnType<typeof openD1Database>) {
  const env={DB:db as unknown as D1Database,APP_ORIGIN:origin,...secrets,
    ASSETS:{fetch:()=>{throw Error("unused");}} as unknown as Fetcher};
  const req=(url:string,method="GET",body?:unknown,cookie="",bearer="",sync=false)=>app.request(origin+"/api"+url,{
    method,headers:{Origin:origin,Cookie:cookie,"Content-Type":"application/json",...(bearer?{Authorization:"Bearer "+bearer}:{})},
    ...(body===undefined?{}:{body:JSON.stringify(body)}),
  },sync?{...env,PRIVATE_SYNC_ENABLED:"1"}:env);
  const account=async(email:string)=>{
    const res=await req("/auth/register","POST",{email,password:"synthetic-passphrase-only"});
    expect(res.ok).toBe(true);return res.headers.get("set-cookie")!.split(";")[0];
  };
  const set=(id:string,term_label:string|null,expected_term_label:string|null,cookie:string)=>
    req("/courses/"+id+"/term","PUT",{term_label,expected_term_label},cookie);
  const snapshot=async(cookie:string)=>(await (await req("/data","GET",undefined,cookie)).json()) as Snapshot;
  return {req,account,set,snapshot};
}

test("only explicit owner selections label a course; label edits leave coursework, scheduling and device/MCP projections alone",async()=>{
  const db=openD1Database(":memory:",{migrationsDir}), {req,account,set,snapshot}=client(db);
  try {
    const owner=await account("owner@example.test"), other=await account("other@example.test");
    const make=async(cookie:string)=>(await (await req("/courses","POST",{name:"Methods",code:"Winter 2030"},cookie)).json() as {id:string}).id;
    const id=await make(owner),untouched=await make(owner),foreign=await make(other);
    await req("/items","POST",{course_id:id,title:"Deadline",kind:"assignment",starts_at:"2030-12-01T10:00:00Z"},owner);
    const before=await snapshot(owner);expect(before.items).toHaveLength(1);
    const label="Học kỳ mùa đông · 2030";
    expect(before.courses.every(c=>c.term_label===null)).toBe(true);
    expect((await set(id,label,null,"")).status).toBe(401);
    for(const wrong of [foreign,"missing"])expect((await set(wrong,label,null,owner)).status).toBe(409);
    for(const invalid of ["","x".repeat(65),"two\nlines",3,{label:"inferred"}])
      expect((await req("/courses/"+id+"/term","PUT",{term_label:invalid,expected_term_label:null},owner)).status).toBe(400);
    const changed=await set(id,"  "+label+"  ",null,owner);
    expect(await changed.json()).toEqual({id,term_label:label});
    expect((await set(id,"stale",null,owner)).status).toBe(409);
    const labeled=await snapshot(owner);
    expect(labeled.courses.find(c=>c.id===id)).toMatchObject({term_label:label,archived_at:null});
    expect(labeled.courses.find(c=>c.id===untouched)?.term_label).toBe(null);
    expect(labeled.items).toEqual(before.items);expect(labeled.changes).toEqual(before.changes);expect(labeled.preferences).toEqual(before.preferences);
    expect((await req("/courses/"+id,"PUT",{name:"Methods",code:"W",color:"sage"},owner)).ok).toBe(true);
    expect((await snapshot(owner)).courses.find(c=>c.id===id)?.term_label).toBe(label);
    const mcp=await (await req("/mcp-token","POST",{},owner)).json() as {token:string};
    const read=await req("/data","GET",undefined,"",mcp.token);
    expect(read.ok).toBe(true);
    const mcpCourses=(await read.json() as Snapshot).courses;expect(mcpCourses).toHaveLength(2);
    expect(mcpCourses.every(c=>!("term_label" in c))).toBe(true);
    expect((await req("/courses/"+id+"/term","PUT",{term_label:null,expected_term_label:label},"",mcp.token)).status).toBe(403);
    const paired=await (await req("/devices/pair","POST",{device_name:"Synthetic",scope:"read_only",ttl_days:1},owner,"",true)).json() as {token:string};
    expect(paired.token).toMatch(/^uld_/);
    for(const route of ["/device-sync?after=0","/device-sync/snapshot?kind=courses"]){
      const r=await req(route,"GET",undefined,"",paired.token,true);expect(r.ok).toBe(true);
      const raw=await r.text();expect(raw).toContain(id);expect(raw).not.toContain("term_label");expect(raw).not.toContain(label);
    }
    expect((await req("/data","GET",undefined,"",paired.token,true)).status).toBe(401);
    expect((await req("/courses/"+id+"/archive","POST",{archived:true},owner)).ok).toBe(true);
    expect(await (await set(id,null,label,owner)).json()).toEqual({id,term_label:null});
    expect((await snapshot(owner)).courses.find(c=>c.id===id)?.archived_at).toBeTruthy();
  } finally {db.close();}
});

test("0030 profiles start ungrouped; full native recovery and additive records merge preserve explicit labels",async()=>{
  const root=await mkdtemp(path.join(os.tmpdir(),"unilens-term-migrate-")),old=path.join(root,"previous"), file=path.join(root,desktopDatabaseName);
  let db:ReturnType<typeof openD1Database>|undefined;
  try {
    await mkdir(old);
    for(const n of (await readdir(migrationsDir)).filter(n=>n.endsWith(".sql") && n<"0031"))await copyFile(path.join(migrationsDir,n),path.join(old,n));
    db=openD1Database(file,{migrationsDir:old});
    const owner=await client(db).account("old@example.test");
    await db.prepare("INSERT INTO courses(id,user_id,name,code,color) SELECT 'existing',id,'Same','Winter 2030','sage' FROM users").run();
    db.close();db=openD1Database(file,{migrationsDir});
    const {set,snapshot,account,req}=client(db);
    expect((await snapshot(owner)).courses[0]).toMatchObject({id:"existing",term_label:null});
    expect((await set("existing","Spring lab",null,owner)).ok).toBe(true);
    const data=await snapshot(owner);
    const copies=path.join(root,"backups"),restored=path.join(root,"recovered");
    await createBackup(file,copies,secrets,new Date("2030-01-01T10:00:00Z"));
    const copy=path.join(copies,(await readdir(copies))[0]);
    await verifyBackup(copy);await importLegacyWorkspace(copy,restored,{migrationsDir});
    const recovered=openD1Database(path.join(restored,desktopDatabaseName),{migrationsDir});
    try {expect((await client(recovered).snapshot(owner)).courses).toEqual(data.courses);}finally{recovered.close();}
    const other=await account("merge@example.test");
    const record={...data.courses[0],id:"older-json-course",term_label:undefined};
    const input={...data,courses:[...data.courses,record]};
    expect((await req("/restore","POST",input,other)).ok).toBe(true);
    const merged=(await snapshot(other)).courses;
    expect(merged).toHaveLength(2);
    const fresh=merged.find(c=>c.term_label==="Spring lab")!;
    expect(fresh.id).not.toBe("existing");expect(merged.some(c=>c.term_label===null)).toBe(true);
    expect((await set(fresh.id,"My current label","Spring lab",other)).ok).toBe(true);
    expect((await req("/restore","POST",input,other)).ok).toBe(true);
    expect((await snapshot(other)).courses.find(c=>c.id===fresh.id)?.term_label).toBe("My current label");
    expect((await snapshot(owner)).courses).toEqual(data.courses);
  }finally{db?.close();await rm(root,{recursive:true,force:true});}
},15_000);
