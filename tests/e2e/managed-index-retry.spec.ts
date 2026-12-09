import path from "node:path";
import os from "node:os";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "@playwright/test";
import { app } from "../../apps/api/index";
import { openD1Database } from "../../apps/desktop/d1-adapter.mjs";
import { createManagedFileStore } from "../../apps/desktop/managed-files";

test.use({serviceWorkers:"block"});
test("a managed PDF with an interrupted original read can explicitly retry and indexes once across a cold reopen", async ({context,page}) => {
  const root=await mkdtemp(path.join(os.tmpdir(),"unilens-managed-retry-")), origin="http://127.0.0.1:39119", dist=path.resolve("dist");
  const open=()=>openD1Database(path.join(root,"fixture.db"),{migrationsDir:path.resolve("migrations")});
  let db=open();
  const files=createManagedFileStore(path.join(root,"files"),{maxTotalBytes:2*1024**2});
  const env={DB:db as unknown as D1Database,LIBRARY_FILES:files,APP_ORIGIN:origin,
    SESSION_SECRET:randomBytes(32).toString("hex"),FEED_SECRET:randomBytes(32).toString("hex"),
    ASSETS:{fetch:()=>{throw Error("unused");}} as unknown as Fetcher};
  const title="Synthetic index fixture.pdf", bytes=await readFile("tests/fixtures/translation-export.pdf");
  const sha256=createHash("sha256").update(bytes).digest("hex");
  let cookie="", reads=0, saves=0;
  const post=async(endpoint:string, body?:Record<string,unknown>)=>{
    const res=await app.request(origin+"/api"+endpoint,{method:"POST",headers:{Origin:origin,Cookie:cookie,"Content-Type":"application/json"},
      ...(body?{body:JSON.stringify(body)}:{})},env);
    expect(res.ok).toBe(true);return res;
  };
  try{
    const registered=await post("/auth/register",{email:"managed-index@example.test",password:"synthetic-password-only"});
    cookie=registered.headers.get("set-cookie")!.split(";")[0];
    const {id:course_id}=await (await post("/courses",{name:"Synthetic term"})).json() as {id:string};
    const {revision_id}=await (await post("/library/uploads",{course_id,name:title,sha256,page_count:3,byte_length:bytes.length})).json() as {revision_id:string};
    const uploaded=await app.request(origin+"/api/library/uploads/"+revision_id+"/parts/0",{method:"PUT",
      headers:{Origin:origin,Cookie:cookie,"Content-Type":"application/octet-stream"},body:new Uint8Array(bytes)},env);
    expect(uploaded.ok).toBe(true);await post("/library/uploads/"+revision_id+"/finish");
    const revision=()=>db.prepare("SELECT id,sha256,state,byte_length FROM library_revisions WHERE id=?").bind(revision_id).first();
    const projection=()=>db.prepare("SELECT revision_id,pages,partial FROM library_revision_text WHERE revision_id=?").bind(revision_id).first();
    const original=await revision();expect(original).toMatchObject({sha256,state:"ready",byte_length:bytes.length});
    expect(await projection()).toBeNull();
    await context.addCookies([{name:"session",value:cookie.slice(8),url:origin,httpOnly:true,sameSite:"Strict"}]);
    await context.route("**/*",async route=>{
      const req=route.request(),u=new URL(req.url());
      if(u.origin!==origin)return route.abort();
      if(u.pathname==="/")return route.fulfill({path:path.join(dist,"index.html"),contentType:"text/html"});
      if(/^\/assets\/[\w.-]+\.(js|mjs|css)$/.test(u.pathname))return route.fulfill({path:path.join(dist,u.pathname.slice(1)),
        contentType:u.pathname.endsWith(".css")?"text/css":"text/javascript"});
      if(!u.pathname.startsWith("/api/"))return route.fulfill({status:404});
      if(u.pathname.endsWith("/parts/0")){
        reads++;
        if(reads===1)return route.fulfill({status:503}); // Interrupted read: no index may be saved.
        if(reads===2)return route.fulfill({body:Buffer.alloc(bytes.length),contentType:"application/octet-stream"}); // Same-size wrong response, not a modified original.
      }
      if(req.method()!=="GET"){
        expect(req.method()).toBe("PUT");expect(u.pathname).toBe("/api/library/revisions/"+revision_id+"/search-text");
        saves++;
      }
      const res=await app.request(req.url(),{method:req.method(),headers:await req.allHeaders(),body:req.postData()??undefined},env);
      return route.fulfill({status:res.status,headers:Object.fromEntries(res.headers),body:Buffer.from(await res.arrayBuffer())});
    });
    const reader=page.getByRole("region",{name:"Document reader"}), retry=reader.getByRole("button",{name:"Retry",exact:true});
    const select=async()=>{
      await page.goto(origin);await page.getByRole("navigation").getByRole("button",{name:"Library",exact:true}).click();
      await page.getByRole("region",{name:"Module documents"}).getByRole("button",{name:new RegExp("Synthetic index fixture")}).click();
    };
    await select();await expect(reader.getByRole("alert")).toContainText("The original PDF could not be opened.");
    await expect(retry).toBeVisible();
    await retry.focus();await page.keyboard.press("Enter");
    await expect.poll(()=>reads).toBe(2);await expect(retry).toBeEnabled();await expect(retry).toBeFocused();
    expect(await projection()).toBeNull();expect(saves).toBe(0);
    await page.keyboard.press("Enter");
    await expect(reader.getByRole("button",{name:"Download original PDF",exact:true})).toBeFocused();
    await expect(reader.getByText("PDF text indexing finished.",{exact:true})).toBeVisible();
    const saved=await projection();expect(saved).toMatchObject({revision_id,partial:0});
    // Only page 1 of the three-page synthetic original contains selectable text.
    expect(JSON.parse(String(saved!.pages))).toEqual([{page:1,text:expect.stringContaining("Synthetic formula and diagram")}]);
    expect(reads).toBe(3);expect(saves).toBe(1);
    await page.goto("about:blank");db.close();db=open();env.DB=db as unknown as D1Database;
    await select();await expect(reader.getByRole("figure",{name:"Original page 1"})).toBeVisible();
    await expect(reader.getByText("PDF text indexing finished.",{exact:true})).toBeVisible();
    expect(reads).toBe(4);expect(saves).toBe(1);expect(await projection()).toEqual(saved);
    expect(await revision()).toEqual(original);
    expect(Buffer.from((await files.readRange(sha256,0,bytes.length,bytes.length))!)).toEqual(bytes);
  }finally{await context.unrouteAll({behavior:"wait"});db.close();await rm(root,{recursive:true,force:true});}
});
