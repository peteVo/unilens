import { createHash, randomBytes } from "node:crypto";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { expect, test, vi } from "vitest";
import { app } from "../apps/api/index";
import { openD1Database } from "../apps/desktop/d1-adapter.mjs";
import { createManagedFileStore, managedFileRelativePath } from "../apps/desktop/managed-files";
import { libraryMaxPdfBytes, libraryPartBytes, type LibraryFileStore } from "../packages/core/library";

const digest=(bytes:Uint8Array)=>createHash("sha256").update(bytes).digest("hex");

test("an explicit owner check examines just the selected native original, without exposing bytes/metadata or writing records",async()=>{
  const root=await mkdtemp(path.join(os.tmpdir(),"unilens-pdf-integrity-")), origin="http://127.0.0.1:39128";
  const db=openD1Database(":memory:",{migrationsDir:path.resolve("migrations")});
  const store=createManagedFileStore(path.join(root,"files"),{maxTotalBytes:2*1024**2});
  const env={DB:db as unknown as D1Database,LIBRARY_FILES:store as LibraryFileStore|undefined,APP_ORIGIN:origin,
    SESSION_SECRET:randomBytes(32).toString("hex"),FEED_SECRET:randomBytes(32).toString("hex"),
    ASSETS:{fetch:()=>{throw Error("unused");}} as unknown as Fetcher};
  const register=async(name:string)=>{
    const res=await app.request(origin+"/api/auth/register",{method:"POST",headers:{Origin:origin,"Content-Type":"application/json"},
      body:JSON.stringify({email:name+"@example.test",password:"synthetic-password-only"})},env);
    expect(res.ok).toBe(true);return res.headers.get("set-cookie")!.split(";")[0];
  };
  try{
    const owner=await register("owner"),other=await register("other");
    const user=await db.prepare("SELECT id FROM users WHERE email='owner@example.test'").first("id");
    await db.prepare("INSERT INTO courses(id,user_id,name,code,color) VALUES('course',?,'Synthetic course','','sage')").bind(user).run();
    const bytes=await readFile("tests/fixtures/exercise.pdf"), sha=digest(bytes), original=path.join(store.directory,managedFileRelativePath(sha));
    // Use the actual upload path that removes SQLite parts after committing the native original.
    const call=(route:string,method:string,body?:BodyInit,type="application/json")=>app.request(origin+"/api/library/"+route,
      {method,headers:{Origin:origin,Cookie:owner,"Content-Type":type},body},env);
    const start=await call("uploads","POST",JSON.stringify({course_id:"course",name:"Synthetic original",source_url:"",sha256:sha,byte_length:bytes.length,page_count:1}));
    expect(start.status).toBe(201);
    const {revision_id:id,document_id:doc}=await start.json() as {revision_id:string;document_id:string};
    expect((await call("uploads/"+id+"/parts/0","PUT",new Uint8Array(bytes),"application/octet-stream")).ok).toBe(true);
    expect((await call("uploads/"+id+"/finish","POST")).ok).toBe(true);
    await db.batch([db.prepare("INSERT INTO library_revisions(id,document_id,user_id,course_id,name,sha256,byte_length,page_count,created_at) VALUES('pending',?,?,'course','Pending',?,12,1,'2030-01-01')").bind(doc,user,"0".repeat(64)),
      db.prepare("INSERT INTO materials(id,user_id,course_id,name,pages,content_hash,created_at,managed) VALUES('mapped',?,'course','Mapped','[]',?,'2030-01-01',1)").bind(user,sha)]);
    const check=(revision=id,cookie=owner,init:RequestInit={},host=origin)=>app.request(host+"/api/library/revisions/"+revision+"/integrity",{
      method:"POST",headers:{Cookie:cookie,Origin:host},...init},env);
    const expectState=async(res:Response,state:string,status=200)=>{
      expect(res.status).toBe(status);expect(res.headers.get("Cache-Control")).toBe("no-store");expect(await res.json()).toEqual({state});
    };
    const changes=()=>db.prepare("SELECT total_changes() AS n").first("n");
    const baseline=await changes(), inspector=vi.spyOn(store,"verifyOriginal");let examined=0;
    expect((await check(id,"")).status).toBe(401);
    expect((await check(id,owner,{headers:{Cookie:owner}})).status).toBe(403);
    expect((await check(id,owner,{headers:{Authorization:"Bearer synthetic",Origin:origin}})).status).toBe(403);
    for(const r of ["pending","mapped","unknown"])await expectState(await check(r),"unsupported",404);
    await expectState(await check(id,other),"unsupported",404);
    await expectState(await check(id,owner,{},"https://example.test"),"unsupported",404);
    await expectState(await check(id,owner,{body:JSON.stringify({file:"unaccepted"})}),"unsupported",400);
    env.LIBRARY_FILES=undefined;await expectState(await check(),"unsupported",404);env.LIBRARY_FILES=store;
    expect(inspector).not.toHaveBeenCalled();
    const attest=async(state:string)=>{await expectState(await check(),state);expect(inspector).toHaveBeenCalledTimes(++examined);};
    await attest("verified");
    const damaged=Buffer.from(bytes);damaged[bytes.length-1]^=1;
    await writeFile(original,damaged);await attest("changed");expect(await readFile(original)).toEqual(damaged);
    await writeFile(original,bytes.subarray(0,bytes.length-1));await attest("changed");
    await rm(original);await attest("missing");
    await mkdir(original);await attest("unreadable");await rm(original,{recursive:true});await writeFile(original,bytes);
    await attest("verified");expect(await changes()).toBe(baseline);
    expect(await db.prepare("SELECT COUNT(*) AS n FROM library_revision_text").first("n")).toBe(0);
    // Even matching bytes on disk do not speak for SQLite parts, which the normal reader prioritizes.
    await db.prepare("INSERT INTO library_parts(revision_id,part_index,content) VALUES(?,0,?)").bind(id,damaged).run();
    const legacy=await changes();
    await expectState(await check(),"changed");expect(inspector).toHaveBeenCalledTimes(examined);
    expect(Buffer.from(await (await call("revisions/"+id+"/parts/0","GET")).arrayBuffer())).toEqual(damaged);
    expect(await changes()).toBe(legacy);expect(await readFile(original)).toEqual(bytes);
    await expectState(await check(id,other),"unsupported",404);
    await db.prepare("UPDATE library_parts SET content=? WHERE revision_id=? AND part_index=0").bind(bytes,id).run();
    await expectState(await check(),"verified");expect(inspector).toHaveBeenCalledTimes(examined);
    // A selected legacy check must not run alongside a whole native file check (including by
    // starting another via the new SQLite branch). Missing/foreign IDs remain indistinguishable.
    await db.prepare("UPDATE library_revisions SET state='ready' WHERE id='pending'").run();
    let release!:()=>void,started!:()=>void;
    const waiting=new Promise<void>(done=>{release=done;}), entered=new Promise<void>(done=>{started=done;});
    inspector.mockImplementationOnce(async()=>{started();await waiting;return "missing";});
    const active=check("pending");
    try{
      await entered;await expectState(await check(),"uncertain");await expectState(await check(id,other),"unsupported",404);
      await expectState(await check(),"uncertain");
    }finally{release();}
    await expectState(await active,"missing");await expectState(await check(),"verified");
    await db.prepare("DELETE FROM library_parts WHERE revision_id=?").bind(id).run();
    // A cancelled request cannot turn an already-computed digest into a claim of verification.
    const ac=new AbortController();
    inspector.mockImplementationOnce(async()=>{ac.abort();return "verified";});
    await expectState(await check(id,owner,{signal:ac.signal}),"uncertain");
    inspector.mockImplementationOnce(async()=>{await db.prepare("DELETE FROM library_revisions WHERE id=?").bind(id).run();return "verified";});
    await expectState(await check(),"uncertain");
    expect(await readFile(original)).toEqual(bytes);
  }finally{db.close();await rm(root,{recursive:true,force:true});}
});

test("native read bounds: only one check at once, no queued work, cooperative chunk cancellation and explicit retry",async()=>{
  const root=await mkdtemp(path.join(os.tmpdir(),"unilens-pdf-check-bounds-"));
  try{
    const store=createManagedFileStore(root,{maxTotalBytes:libraryMaxPdfBytes});
    const bytes=Buffer.alloc(1_048_576+32,7), sha=digest(bytes);await store.put(sha,bytes);
    const fresh=()=>new AbortController().signal, run=(size:number,signal=fresh())=>store.verifyOriginal!(sha,size,signal);
    for(const size of [0,-1,1.5,libraryMaxPdfBytes+1])expect(await run(size)).toBe("uncertain");
    const first=run(bytes.length);expect(await run(bytes.length)).toBe("uncertain");expect(await first).toBe("verified");
    const ac=new AbortController(), original=ac.signal.throwIfAborted.bind(ac.signal);let checkpoints=0;
    // Abort at the second chunk boundary, without wall-clock races or filesystem-wide instrumentation.
    vi.spyOn(ac.signal,"throwIfAborted").mockImplementation(()=>{if(++checkpoints===3)ac.abort();original();});
    expect(await run(bytes.length,ac.signal)).toBe("uncertain");expect(checkpoints).toBe(3);
    expect(await run(bytes.length)).toBe("verified");
  }finally{await rm(root,{recursive:true,force:true});}
});
