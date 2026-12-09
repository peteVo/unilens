import path from "node:path";
import os from "node:os";
import { createHash, randomBytes } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { app } from "../../apps/api/index";
import { openD1Database } from "../../apps/desktop/d1-adapter.mjs";
import { createManagedFileStore, managedFileRelativePath } from "../../apps/desktop/managed-files";
import { messages } from "../../apps/web/src/i18n";

const locales:Record<string,{de:string;vi:string}>=JSON.parse(readFileSync("apps/web/src/locales.json","utf8"));
test.use({serviceWorkers:"block"});
function gate(){let release!:()=>void;const wait=new Promise<void>(resolve=>release=resolve);return {wait,release};}

for(const lang of ["en","de","vi"] as const)test(`selected managed PDF integrity is explicit, cancellable and revision-scoped (${lang})`,async({page,context})=>{
  const root=await mkdtemp(path.join(os.tmpdir(),"unilens-reader-integrity-")),origin="http://127.0.0.1:39129",dist=path.resolve("dist");
  const db=openD1Database(":memory:",{migrationsDir:path.resolve("migrations")}),files=createManagedFileStore(root,{maxTotalBytes:2*1024**2});
  const env={DB:db as unknown as D1Database,LIBRARY_FILES:files,APP_ORIGIN:origin,SESSION_SECRET:randomBytes(32).toString("hex"),
    FEED_SECRET:randomBytes(32).toString("hex"),ASSETS:{fetch:()=>{throw Error("unused");}} as unknown as Fetcher};
  const t=(s:string)=>lang==="en"?s:locales[s][lang], calls:string[]=[],unexpected:string[]=[];
  let held:ReturnType<typeof gate>|undefined,invalid=false,noCapability=false, downloads=0;
  page.on("download",()=>downloads++);
  try{
    const res=await app.request(origin+"/api/auth/register",{method:"POST",headers:{"Content-Type":"application/json",Origin:origin},
      body:JSON.stringify({email:"check@example.test",password:"synthetic-password-only"})},env);
    expect(res.ok).toBe(true);
    await context.addCookies([{url:origin,name:"session",value:res.headers.get("set-cookie")!.split(";")[0].slice(8),httpOnly:true,sameSite:"Strict"}]);
    const user=await db.prepare("SELECT id FROM users").first("id"), pdf=await readFile("tests/fixtures/translation-export.pdf");
    const sha=createHash("sha256").update(pdf).digest("hex"), original=path.join(root,managedFileRelativePath(sha));
    await files.put(sha,pdf);
    await db.batch([db.prepare("INSERT INTO preferences(user_id,language,reminders) VALUES(?,?,0)").bind(user,lang),
      db.prepare("INSERT INTO courses(id,user_id,name,code,color) VALUES('course',?,'Synthetic course','','sage')").bind(user),
      db.prepare("INSERT INTO library_documents(id,user_id,course_id,name,created_at) VALUES('doc',?,'course','Synthetic original','2030-01-02')").bind(user),
      db.prepare("INSERT INTO library_revisions(id,document_id,user_id,course_id,name,sha256,byte_length,page_count,created_at,state) VALUES('a','doc',?,'course','First',?,?,3,'2030-01-02','ready'),('b','doc',?,'course','Legacy',?,3,1,'2030-01-01','ready')").bind(user,sha,pdf.length,user,"0".repeat(64)),
      db.prepare("INSERT INTO library_parts(revision_id,part_index,content) VALUES('b',0,?)").bind(new Uint8Array([7,7,7])),
      db.prepare("INSERT INTO library_revision_text(revision_id,pages,partial) VALUES('a','[]',0)"),
      db.prepare("INSERT INTO materials(id,user_id,course_id,name,pages,content_hash,created_at,managed) VALUES('material',?,'course','Mapped notes','[]',?,'2030-01-01',1)").bind(user,sha)]);
    const changes=()=>db.prepare("SELECT total_changes() AS n").first("n"),baseline=await changes();
    await context.addInitScript(()=>{if(location.search!=="?web")Object.defineProperty(window,"uniLensDesktop",{value:{version:1,profile:async()=>({firstRun:false,language:"en",storageGiB:1,localModel:null})}});});
    await context.route("**/*",async route=>{
      const req=route.request(),u=new URL(req.url());
      if(u.origin!==origin){unexpected.push("external");return route.abort();}
      if(u.pathname==="/")return route.fulfill({path:path.join(dist,"index.html"),contentType:"text/html"});
      if(/^\/assets\/[\w.-]+\.(js|mjs|css)$/.test(u.pathname))return route.fulfill({path:path.join(dist,u.pathname.slice(1)),contentType:u.pathname.endsWith(".css")?"text/css":"text/javascript"});
      if(!u.pathname.startsWith("/api/"))return route.fulfill({status:404});
      const id=/^\/api\/library\/revisions\/([ab])\/integrity$/.exec(u.pathname)?.[1];
      if(req.method()!=="GET"){
        if(req.method()!=="POST" || !id || req.postData() || u.search){unexpected.push("unexpected operation");return route.abort();}
        calls.push(id);
      }
      const pause=id?held:undefined;
      const response=await app.request(req.url(),{method:req.method(),headers:await req.allHeaders(),body:req.postData()??undefined},
        id && noCapability ? {...env,LIBRARY_FILES:undefined} : env);
      if(pause)await pause.wait;
      if(id && invalid)return route.fulfill({status:200,contentType:"application/json",body:" ".repeat(300)+'{"state":"verified"}'});
      return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())}).catch(()=>{});
    });
    const nav=page.getByRole("navigation"), catalog=page.getByRole("region",{name:t("Module documents")}), reader=page.getByRole("region",{name:t("Document reader")});
    const check=reader.getByRole("button",{name:t("Check original"),exact:true}), cancel=reader.getByRole("button",{name:t("Cancel check"),exact:true});
    const status=(text:string)=>reader.getByText(t(text),{exact:true});
    const active=async(search="")=>{
      await page.goto(origin+"/"+search);await nav.getByRole("button",{name:messages[lang].library,exact:true}).click();
      await catalog.getByRole("button",{name:/Synthetic original/}).click();
      await expect(reader.getByRole("button",{name:t("Download original PDF"),exact:true})).toBeVisible();
    };
    const press=async(text:string)=>{await check.focus();await page.keyboard.press("Enter");await expect(status(text)).toBeVisible();await expect(check).toBeFocused();};
    await active();expect(calls).toEqual([]);await expect(check).toBeVisible();
    const verified="The original matched this revision’s saved size and fingerprint at the time of the check.";
    const changed="The original does not match this revision’s saved size or fingerprint.";
    const uncertain="The check was inconclusive. You can check again.";
    await press(verified);
    const wrong=Buffer.from(pdf);wrong[wrong.length-1]^=1;await writeFile(original,wrong);
    await press(changed);expect(await readFile(original)).toEqual(wrong);
    await rm(original);await press("No managed original was found for this revision.");
    await mkdir(original);await press("The managed original could not be read safely.");await rm(original,{recursive:true});await writeFile(original,pdf);
    invalid=true;await press(uncertain);invalid=false;
    held=gate();await check.press("Enter");await expect(cancel).toBeVisible();await expect.poll(()=>calls.length).toBe(6);
    await check.dispatchEvent("click");await page.keyboard.press("Tab");await expect(cancel).toBeFocused();await page.keyboard.press("Enter");
    await expect(status("Check cancelled. No result was recorded.")).toBeVisible();await expect(check).toBeFocused();
    held.release();held=undefined;
    held=gate();await check.press("Enter");await expect.poll(()=>calls.length).toBe(7);
    await reader.getByLabel(t("PDF revision")).selectOption("b");
    held.release();held=undefined;
    await expect(status("The original PDF could not be opened.")).toBeVisible();await expect(status(verified)).toHaveCount(0);
    await expect(reader.getByRole("button",{name:t("Retry"),exact:true})).toBeVisible();
    await press(changed); // Complete legacy SQLite bytes disagree with the saved fingerprint.
    noCapability=true;await press("An integrity check is not available for this revision or storage type.");noCapability=false;
    await catalog.getByRole("button",{name:/Mapped notes/}).click();await expect(check).toHaveCount(0);
    await active("?web");await expect(check).toHaveCount(0);
    expect(calls).toEqual(["a","a","a","a","a","a","a","b","b"]);expect(unexpected).toEqual([]);expect(downloads).toBe(0);
    expect(await changes()).toBe(baseline);expect(await readFile(original)).toEqual(pdf);
  }finally{held?.release();await context.unrouteAll({behavior:"wait"});db.close();await rm(root,{recursive:true,force:true});}
});
