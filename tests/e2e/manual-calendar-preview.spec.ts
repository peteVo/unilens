import path from "node:path";
import { randomBytes } from "node:crypto";
import { expect, test } from "@playwright/test";
import { app } from "../../apps/api/index";
import { openD1Database } from "../../apps/desktop/d1-adapter.mjs";
import { messages } from "../../apps/web/src/i18n";
import { readFileSync } from "node:fs";
const locales:Record<string,{de:string;vi:string}>=JSON.parse(readFileSync("apps/web/src/locales.json","utf8"));

test.use({serviceWorkers:"block",viewport:{width:320,height:740}});
function gate(){let release!:()=>void;const wait=new Promise<void>(resolve=>release=resolve);return {release,wait};}
function calendar(uid:string) {
  return ["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//Test//EN","BEGIN:VEVENT","UID:"+uid,
    "DTSTART;VALUE=DATE:20990901","SUMMARY:Synthetic item","END:VEVENT","END:VCALENDAR",""].join("\r\n");
}
for(const lang of ["en","de","vi"] as const)test(`manual preview binds exact selection, rechecks conflict and never replays an uncertain write (${lang})`,async({page,context})=>{
  const origin="http://127.0.0.1:39127", dist=path.resolve("dist");
  const db=openD1Database(":memory:",{migrationsDir:path.resolve("migrations")});
  const env={DB:db as unknown as D1Database,APP_ORIGIN:origin,SESSION_SECRET:randomBytes(32).toString("hex"),
    ASSETS:{fetch:()=>{throw Error("unused");}} as unknown as Fetcher};
  const t=(key:string,...args:unknown[])=>(lang==="en"?key:locales[key][lang]).replace(/\{(\d+)\}/g,(_,i)=>String(args[Number(i)]));
  const abandoned=gate(),returned=gate(),first=gate(),last=gate(), previews:unknown[]=[], applies:unknown[]=[], external:string[]=[];
  try{
    const signed=await app.request(origin+"/api/auth/register",{method:"POST",headers:{Origin:origin,"Content-Type":"application/json"},
      body:JSON.stringify({email:"preview@example.test",password:"synthetic-password-only"})},env);
    expect(signed.status).toBe(200);
    await context.addCookies([{name:"session",value:signed.headers.get("set-cookie")!.split(";")[0].slice(8),url:origin,httpOnly:true,sameSite:"Strict"}]);
    const user=await db.prepare("SELECT id FROM users").first("id");
    await db.batch([db.prepare("INSERT INTO preferences(user_id,language) VALUES(?,?)").bind(user,lang),
      db.prepare("INSERT INTO sources(id,user_id,name,kind,status) VALUES('owned',?,'Synthetic term','file','not_configured')").bind(user)]);
    await context.route("**/*",async route=>{
      const req=route.request(),u=new URL(req.url());
      if(u.origin!==origin){external.push("external request");return route.abort();}
      if(u.pathname==="/")return route.fulfill({path:path.join(dist,"index.html"),contentType:"text/html"});
      if(/^\/assets\/[\w.-]+\.(?:js|css)$/.test(u.pathname))return route.fulfill({path:path.join(dist,u.pathname.slice(1)),contentType:u.pathname.endsWith(".js")?"text/javascript":"text/css"});
      if(!u.pathname.startsWith("/api/"))return route.fulfill({status:404});
      if(req.method()!=="GET"){
        if(u.pathname==="/api/import/preview")previews.push(req.postDataJSON());
        else if(u.pathname==="/api/import")applies.push(req.postDataJSON());
        else {external.push("unexpected write");return route.abort();}
      }
      const res=await app.request(req.url(),{method:req.method(),headers:await req.allHeaders(),body:req.postData()??undefined},env);
      if(u.pathname==="/api/import/preview"){
        if(previews.length===1){await abandoned.wait;try {await route.fulfill({status:res.status,body:await res.text()});} catch {/* dismissed fetch */} finally {returned.release();}return;}
        if(previews.length===2){await first.wait;return route.fulfill({status:res.status,body:await res.text()}).catch(()=>{});}
        if(previews.length===3)return route.fulfill({json:{state:"ready",added:500,updated:1,unchanged:0}}); // invalid aggregate
      }
      if(u.pathname==="/api/import" && applies.length===2){expect(res.status).toBe(200);await last.wait;return route.abort();}
      return route.fulfill({status:res.status,headers:Object.fromEntries(res.headers),body:await res.text()});
    });
    await page.goto(origin);
    await page.getByRole("button",{name:t("Open navigation"),exact:true}).press("Enter");
    await page.getByRole("navigation").getByRole("button",{name:messages[lang].sources,exact:true}).press("Enter");
    const opener=page.getByRole("main").getByRole("button",{name:messages[lang].import,exact:true}).first();
    await opener.press("Enter");
    const dialog=page.getByRole("dialog",{name:t("Import a calendar")}), name=dialog.getByLabel(t("Source name"),{exact:true});
    const file=dialog.getByLabel(t("Calendar file"),{exact:true}), source=dialog.getByLabel(t("Calendar to update"));
    const preview=dialog.getByRole("button",{name:t("Preview changes"),exact:true}), confirm=dialog.getByRole("button",{name:t("Confirm import"),exact:true});
    const choose=(uid:string)=>file.setInputFiles({name:"same-name.ics",mimeType:"text/calendar",buffer:Buffer.from(calendar(uid))});
    const counts=()=>expect(dialog.getByRole("status")).toContainText(t("New: {0}. Updated: {1}. Unchanged: {2}.",1,0,0));
    const total=()=>db.prepare("SELECT total_changes() AS n").first("n");
    const baseline=await total();
    // The focused field must not dismiss the dialog if Enter is pressed while the required file is still empty.
    await expect(name).toBeFocused();await page.keyboard.press("Enter");await expect(file).toBeFocused();
    await choose("abandoned");await name.press("Enter");await expect.poll(()=>previews.length).toBe(1);
    await page.keyboard.press("Escape");await expect(dialog).toHaveCount(0);await expect(opener).toBeFocused();
    await page.keyboard.press("Enter");await expect(name).toBeFocused();await expect(file).toHaveValue("");
    await page.keyboard.press("Tab");await expect(source).toBeFocused();
    abandoned.release();await returned.wait;await expect(source).toBeFocused();await expect(dialog.getByRole("status")).toHaveCount(0);
    await choose("old");await name.fill("Term");await name.press("Enter"); // implicit submission is read-only
    await expect.poll(()=>previews.length).toBe(2);
    await source.selectOption("owned");first.release();
    await expect(confirm).toBeDisabled();await expect(dialog.getByRole("status")).toHaveCount(0);
    await preview.click();await expect(dialog.getByRole("alert")).toHaveText(t("Preview unavailable. Nothing was imported."));
    await expect(confirm).toBeDisabled();
    await preview.click();await counts();
    await choose("replacement");await expect(confirm).toBeDisabled();await expect(dialog.getByRole("status")).toHaveCount(0);
    await preview.click();await counts();await name.fill("Reviewed name");await expect(confirm).toBeDisabled();
    await preview.click();await counts();
    expect(await total()).toBe(baseline);expect(applies).toEqual([]);
    // An independent action starts a source check after the read-only preview.
    await db.prepare("UPDATE sources SET status='syncing',last_attempt=? WHERE id='owned'").bind(new Date().toISOString()).run();
    await confirm.click();await expect(dialog.getByRole("alert")).toHaveText(t("A check for this source is already running."));
    await expect(confirm).toBeDisabled();expect(applies).toHaveLength(1);
    expect(await db.prepare("SELECT COUNT(*) AS n FROM items").first("n")).toBe(0);
    await db.prepare("UPDATE sources SET status='not_configured',last_attempt=NULL WHERE id='owned'").run();
    await preview.click();await counts();await confirm.focus();await page.keyboard.press("Enter");
    await expect.poll(()=>applies.length).toBe(2);await expect(file).toBeDisabled();await expect(confirm).toBeDisabled();
    await page.keyboard.press("Escape");await expect(dialog).toBeVisible();await confirm.dispatchEvent("click");
    last.release();await expect(dialog.getByRole("alert")).toHaveText(t("Import could not be confirmed. Reload the workspace and check Sources before trying again."));
    await expect(dialog.getByRole("alert").locator("..")).toBeFocused();
    await expect(preview).toBeDisabled();await expect(confirm).toBeDisabled();
    expect(applies).toEqual([previews.at(-1),previews.at(-1)]);
    expect(applies[1]).toEqual({name:"Reviewed name",source_id:"owned",text:calendar("replacement")});
    expect((await db.prepare("SELECT external_id,source_id FROM items").all()).results).toEqual([{external_id:"replacement",source_id:"owned"}]);
    await page.keyboard.press("Escape");await expect(dialog).toHaveCount(0);await expect(opener).toBeFocused();
    // A fresh, explicitly confirmed import closes and returns focus to the invoking control, including the other Sources entry.
    const alternate=page.getByRole("main").getByRole("button",{name:messages[lang].import,exact:true}).last();
    await alternate.press("Enter");await expect(name).toBeFocused();
    await choose("confirmed");await source.selectOption("owned");await preview.press("Enter");await counts();
    await expect.poll(()=>dialog.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
    await confirm.press("Enter");await expect(dialog).toHaveCount(0);await expect(alternate).toBeFocused();
    await page.keyboard.press("Enter");await expect(name).toBeFocused();await expect(file).toHaveValue("");
    await page.keyboard.press("Escape");await expect(alternate).toBeFocused();
    expect(applies).toHaveLength(3);expect(external).toEqual([]);
  }finally{abandoned.release();first.release();last.release();await context.unrouteAll({behavior:"wait"});db.close();}
});
