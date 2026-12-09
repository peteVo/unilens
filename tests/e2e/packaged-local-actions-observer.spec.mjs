import path from "node:path";
import os from "node:os";
import { createHash, randomBytes } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { app } from "../../apps/api/index";
import { openD1Database } from "../../apps/desktop/d1-adapter.mjs";
import { createManagedFileStore } from "../../apps/desktop/managed-files";
import { confirmSmokeProfile, observeLocalActions } from "../../apps/desktop/smoke-local-actions.mjs";

test.use({serviceWorkers:"block"});
test("the opt-in smoke observer uses the actual built UI and rejects reuse of a nonempty synthetic profile",async({page,context})=>{
  const root=await mkdtemp(path.join(os.tmpdir(),"unilens-smoke-actions-")),origin="http://127.0.0.1:39130",dist=path.resolve("dist");
  const db=openD1Database(":memory:",{migrationsDir:path.resolve("migrations")}), files=createManagedFileStore(root,{maxTotalBytes:2*1024**2});
  const env={DB:db,LIBRARY_FILES:files,APP_ORIGIN:origin,SESSION_SECRET:randomBytes(32).toString("hex"),
    FEED_SECRET:randomBytes(32).toString("hex"),ASSETS:{fetch:()=>{throw Error("unused");}}};
  try{
    const fixture=path.resolve("tests/fixtures/blank-page.pdf"),pdf=await readFile(fixture),sha=createHash("sha256").update(pdf).digest("hex");
    // Test the identity guard itself; no installer or Electron process is launched here.
    const identity=(packaged,profile,executable)=>({evaluate:async fn=>fn({app:{isPackaged:packaged,getPath:name=>name==="exe"?executable:profile}})});
    await confirmSmokeProfile(identity(true,root,fixture),root,fixture);
    for(const candidate of [identity(false,root,fixture),identity(true,os.tmpdir(),fixture),identity(true,root,root)])
      await expect(confirmSmokeProfile(candidate,root,fixture)).rejects.toThrow(/fresh smoke profile/);
    const signed=await app.request(origin+"/api/auth/register",{method:"POST",headers:{Origin:origin,"Content-Type":"application/json"},
      body:JSON.stringify({email:"desktop-smoke@example.test",password:"desktop-smoke-synthetic-pass"})},env);
    expect(signed.ok).toBe(true);
    await context.addCookies([{url:origin,name:"session",value:signed.headers.get("set-cookie").split(";")[0].slice(8),httpOnly:true,sameSite:"Strict"}]);
    const user=await db.prepare("SELECT id FROM users").first("id");
    await files.put(sha,pdf);await db.batch([
      db.prepare("INSERT INTO courses(id,user_id,name,code,color) VALUES('course',?,'Desktop PDF fixture','','sage')").bind(user),
      db.prepare("INSERT INTO library_documents(id,user_id,course_id,name,created_at) VALUES('doc',?,'course','blank-page.pdf','2030-01-01')").bind(user),
      db.prepare("INSERT INTO library_revisions(id,document_id,user_id,course_id,name,sha256,byte_length,page_count,created_at,state) VALUES('revision','doc',?,'course','blank-page.pdf',?,?,1,'2030-01-01','ready')").bind(user,sha,pdf.length),
      db.prepare("INSERT INTO library_revision_text(revision_id,pages,partial) VALUES('revision','[]',0)")]);
    await context.addInitScript(()=>Object.defineProperty(window,"uniLensDesktop",{value:{version:1,profile:async()=>({firstRun:false,language:"en",storageGiB:1,localModel:null})}}));
    const writes=[];
    await context.route("**/*",async route=>{
      const req=route.request(),u=new URL(req.url());
      if(u.origin!==origin)return route.abort();
      if(u.pathname==="/")return route.fulfill({path:path.join(dist,"index.html"),contentType:"text/html"});
      if(/^\/assets\/[\w.-]+\.(?:js|mjs|css)$/.test(u.pathname))return route.fulfill({path:path.join(dist,u.pathname.slice(1)),contentType:u.pathname.endsWith(".css")?"text/css":"text/javascript"});
      if(!u.pathname.startsWith("/api/"))return route.fulfill({status:404});
      if(req.method()!=="GET")writes.push([req.method(),u.pathname]);
      const res=await app.request(req.url(),{method:req.method(),headers:await req.allHeaders(),body:req.postData()??undefined},env);
      return route.fulfill({status:res.status,headers:Object.fromEntries(res.headers),body:Buffer.from(await res.arrayBuffer())});
    });
    await page.goto(origin);
    await observeLocalActions(page,origin,fixture);
    await expect(page.getByRole("heading",{name:"Library",exact:true})).toBeVisible();
    expect(writes).toEqual([["PUT","/api/preferences"],["POST","/api/library/revisions/revision/integrity"],
      ["POST","/api/import/preview"],["POST","/api/import"],["PUT","/api/preferences"]]);
    await expect(observeLocalActions(page,origin,fixture)).rejects.toThrow(/Expected new synthetic course/);
    expect(writes).toHaveLength(5);
  }finally{await context.unrouteAll({behavior:"wait"});db.close();await rm(root,{recursive:true,force:true});}
});
