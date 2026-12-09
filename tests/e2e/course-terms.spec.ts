import path from "node:path";
import { readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { expect, test, type Page, type Locator } from "@playwright/test";
import { app } from "../../apps/api/index";
import { openD1Database } from "../../apps/desktop/d1-adapter.mjs";
import { messages } from "../../apps/web/src/i18n";

const locales:Record<string,{de:string;vi:string}>=JSON.parse(readFileSync("apps/web/src/locales.json","utf8"));
test.use({serviceWorkers:"block",viewport:{width:320,height:720}});
async function tabTo(page:Page,target:Locator,key="Tab"){
  await expect(target).toBeVisible();
  for(let i=0;i<100;i++){if(await target.evaluate(el=>el===document.activeElement))return;await page.keyboard.press(key);}
  await expect(target).toBeFocused();
}
for(const lang of ["en","de","vi"] as const)test(`explicit term edit, conflict and exact-label filter (${lang})`,async({page,context})=>{
  const origin="http://127.0.0.1:39125",dist=path.resolve("dist"), db=openD1Database(":memory:",{migrationsDir:path.resolve("migrations")});
  const env={DB:db as unknown as D1Database,APP_ORIGIN:origin,SESSION_SECRET:randomBytes(32).toString("hex"),
    FEED_SECRET:randomBytes(32).toString("hex"),ASSETS:{fetch:()=>{throw Error("unused");}} as unknown as Fetcher};
  const t=(key:string,value="")=>(lang==="en"?key:locales[key][lang]).replace("{0}",value);
  const writes:{id:string;term_label:string|null;expected_term_label:string|null}[]=[];
  let lose=false;
  try{
    const res=await app.request(origin+"/api/auth/register",{method:"POST",headers:{Origin:origin,"Content-Type":"application/json"},
      body:JSON.stringify({email:"terms@example.test",password:"synthetic-password-only"})},env);
    expect(res.ok).toBe(true);await context.addCookies([{name:"session",value:res.headers.get("set-cookie")!.split(";")[0].slice(8),url:origin,httpOnly:true,sameSite:"Strict"}]);
    const user=await db.prepare("SELECT id FROM users").first("id");
    await db.batch([
      db.prepare("INSERT INTO preferences(user_id,language) VALUES(?,?)").bind(user,lang),
      db.prepare("INSERT INTO courses(id,user_id,name,code,color,term_label,archived_at) VALUES('a',?,'Methods','M','sage',NULL,NULL),('b',?,'Methods','M','sage','ungrouped',NULL),('c',?,'Other','O','sage','ungrouped',NULL),('d',?,'Past','P','sage',?,'2029-01-03T00:00:00Z')").bind(user,user,user,user,t("No term assigned")),
      db.prepare("INSERT INTO items(id,user_id,course_id,title,kind,starts_at,status,verification) VALUES('task',?,'a','Retained deadline','assignment','2031-03-03T11:30:00Z','open','confirmed')").bind(user),
    ]);
    await context.route("**/*",async route=>{
      const req=route.request(),u=new URL(req.url());
      if(u.origin!==origin)return route.abort();
      if(u.pathname==="/")return route.fulfill({path:path.join(dist,"index.html"),contentType:"text/html"});
      if(/^\/assets\/[\w.-]+\.(js|css)$/.test(u.pathname))return route.fulfill({path:path.join(dist,u.pathname.slice(1)),contentType:u.pathname.endsWith(".js")?"text/javascript":"text/css"});
      if(!u.pathname.startsWith("/api/"))return route.fulfill({status:404});
      if(req.method()!=="GET"){
        expect(req.method()).toBe("PUT");expect(u.pathname).toMatch(/^\/api\/courses\/a\/term$/);
        writes.push({id:"a",...req.postDataJSON()});
      }
      const response=await app.request(req.url(),{method:req.method(),headers:await req.allHeaders(),body:req.postData()??undefined},env);
      if(lose && req.method()==="PUT"){expect(response.status).toBe(200);return route.abort();}
      return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:await response.text()});
    });
    async function navigate(key:"courses"|"tasks"){
      await tabTo(page,page.getByRole("button",{name:t("Open navigation"),exact:true})); await page.keyboard.press("Enter");
      await tabTo(page,page.getByRole("navigation").getByRole("button",{name:new RegExp("^"+messages[lang][key])}),"Shift+Tab");await page.keyboard.press("Enter");
    }
    await page.goto(origin);await navigate("courses");
    const filter=page.getByRole("combobox",{name:t("Filter courses by term")});
    const cards=page.getByRole("article"), first=page.getByRole("article",{name:"Methods (M) · a",exact:true});
    const trigger=first.getByRole("button",{name:t("Edit course term: {0}","Methods (M) · a")});
    const dialog=page.getByRole("dialog",{name:t("Edit course term")}), input=dialog.getByRole("textbox",{name:t("Course term")});
    const open=async()=>{await tabTo(page,trigger);await page.keyboard.press("Enter");await expect(input).toBeFocused();};
    const submit=async()=>{await tabTo(page,dialog.getByRole("button",{name:t("Save course term")}));await page.keyboard.press("Enter");};
    const closeError=async()=>{await expect(dialog.getByRole("button",{name:t("Close")})).toBeFocused();await page.keyboard.press("Enter");await expect(dialog).toHaveCount(0);};
    await expect(filter).toHaveValue("all");await expect(cards).toHaveCount(3);
    await expect(filter.getByRole("option",{name:t("Course term: {0}","ungrouped"),exact:true})).toHaveCount(1);
    await expect(filter.getByRole("option",{name:t("No term assigned"),exact:true})).toHaveCount(1);
    await expect(filter.getByRole("option",{name:t("Course term: {0}",t("No term assigned")),exact:true})).toHaveCount(1);
    await expect(first.getByText(t("Course ID: {0}","a"),{exact:true})).toBeVisible();
    await open();await page.keyboard.type("not saved");await page.keyboard.press("Escape");await expect(trigger).toBeFocused();expect(writes).toEqual([]);
    await tabTo(page,filter);await page.keyboard.press("Home");await page.keyboard.press("ArrowDown");await expect(filter).toHaveValue("ungrouped");
    await expect(cards).toHaveCount(1);await open();await page.keyboard.type("ungrouped");await submit();
    await expect(dialog).toHaveCount(0);await expect(cards).toHaveCount(0);await expect(filter).toBeFocused();
    // The real user label "ungrouped" must not collide with the no-term filter.
    await filter.selectOption("label:ungrouped");await expect(cards).toHaveCount(3);
    await expect(first).toContainText(t("Course term: {0}","ungrouped"));
    await open();await input.fill("Autumn");
    await db.prepare("UPDATE courses SET term_label='Another session' WHERE id='a'").run();
    await submit();await expect(dialog.getByRole("alert")).toContainText(t("The term changed. Your edit was not saved. Close and review the current course label."));
    await closeError();await expect(filter).toBeFocused();await expect(cards).toHaveCount(2);
    expect(writes).toEqual([{id:"a",term_label:"ungrouped",expected_term_label:null},{id:"a",term_label:"Autumn",expected_term_label:"ungrouped"}]);
    await filter.selectOption("label:Another session");await expect(cards).toHaveCount(1);await open();await expect(input).toHaveValue("Another session");
    await page.keyboard.press("ControlOrMeta+a");await page.keyboard.press("Backspace");await submit();await expect(dialog).toHaveCount(0);
    await expect(filter).toBeFocused();await expect(cards).toHaveCount(0);
    await filter.selectOption("ungrouped");await open();await expect(input).toHaveValue("");await input.fill("Confirmed on server only");lose=true;
    await submit();await expect(dialog.getByRole("alert")).toContainText(t("The term change could not be confirmed. Reload the workspace and check the label before trying again."));
    await closeError();await expect(trigger).toBeFocused();await expect(first).not.toContainText("Confirmed on server only");
    await expect(page.getByRole("alert")).toHaveText(t("The term change could not be confirmed. Reload the workspace and check the label before trying again."));
    expect(writes).toHaveLength(4);
    expect(await db.prepare("SELECT term_label FROM courses WHERE id='a'").first("term_label")).toBe("Confirmed on server only");
    const preview=page.getByRole("button",{name:t("Preview semester rollover")});await preview.click();
    const rollover=page.getByRole("dialog",{name:t("Preview semester rollover")});await expect(rollover.getByRole("checkbox")).toHaveCount(3);
    await page.keyboard.press("Escape");expect(writes).toHaveLength(4);
    await page.reload();await navigate("courses");await expect(first).toContainText(t("Course term: {0}","Confirmed on server only"));
    await expect(page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).resolves.toBe(true);
    await navigate("tasks");await expect(page.getByText("Retained deadline",{exact:true})).toBeVisible();
    await expect(page.getByText("Confirmed on server only",{exact:false})).toHaveCount(0);
    expect(await db.prepare("SELECT starts_at FROM items WHERE id='task'").first("starts_at")).toBe("2031-03-03T11:30:00Z");
  }finally{await context.unrouteAll({behavior:"wait"});db.close();}
});
