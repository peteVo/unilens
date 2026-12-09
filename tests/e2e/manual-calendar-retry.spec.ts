import path from "node:path";
import { randomBytes } from "node:crypto";
import { expect, test } from "@playwright/test";
import { app } from "../../apps/api/index";
import { openD1Database } from "../../apps/desktop/d1-adapter.mjs";

test.use({serviceWorkers:"block"});
test("manual calendar fallback rejects partial overlap; explicitly retrying the same file preserves a completed deadline", async ({page,context}) => {
  const origin = "http://127.0.0.1:39115", dist = path.resolve("dist");
  const db = openD1Database(":memory:",{migrationsDir:path.resolve("migrations")});
  const email = "manual-file@example.test", env = {
    DB:db as unknown as D1Database, APP_ORIGIN:origin,
    SESSION_SECRET:randomBytes(32).toString("hex"), FEED_SECRET:randomBytes(32).toString("hex"),
    ASSETS:{fetch:() => {throw Error("unused");}} as unknown as Fetcher,
  };
  const firstTitle = "Synthetic optics deadline", secondTitle = "Synthetic lab assignment";
  function ics(records:[string,string,string][]) {
    const events = records.flatMap(([uid,title,time])=>["BEGIN:VEVENT","UID:"+uid,"DTSTART:"+time,"SUMMARY:"+title,"END:VEVENT"]);
    return Buffer.from(["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//UniLens//Synthetic//EN",...events,"END:VCALENDAR",""].join("\r\n"));
  }
  const imports:{status:number; explicit:boolean}[] = [], unexpected:string[] = [];
  try {
    const signed = await app.request(origin+"/api/auth/register",{method:"POST", headers:{Origin:origin,"Content-Type":"application/json"},
      body:JSON.stringify({email,password:"synthetic-password-only"})},env);
    expect(signed.ok).toBe(true);
    await context.addCookies([{name:"session",value:signed.headers.get("set-cookie")!.split(";")[0].slice(8),url:origin,httpOnly:true,sameSite:"Strict"}]);
    await context.route("**/*",async route => {
      const req = route.request(), u = new URL(req.url());
      if (u.origin !== origin) { unexpected.push("external"); return route.abort(); }
      if (u.pathname === "/") return route.fulfill({path:path.join(dist,"index.html"),contentType:"text/html"});
      if (/^\/assets\/[\w.-]+\.(?:js|css)$/.test(u.pathname)) return route.fulfill({path:path.join(dist,u.pathname.slice(1)),
        contentType:u.pathname.endsWith(".js")?"text/javascript":"text/css"});
      if (u.pathname.startsWith("/api/")) {
        if (req.method()!=="GET" && /^\/api\/(?:connectors|devices|device-sync)(?:\/|$)/.test(u.pathname)) {unexpected.push("non-file write");return route.abort();}
        const res = await app.request(req.url(),{method:req.method(),headers:await req.allHeaders(),body:req.postData() ?? undefined},env);
        if (u.pathname === "/api/import") imports.push({status:res.status,explicit:Boolean(req.postDataJSON().source_id)});
        return route.fulfill({status:res.status,headers:Object.fromEntries(res.headers),body:await res.text()});
      }
      return route.fulfill({status:404});
    });
    const snapshot = async () => (await db.prepare("SELECT id,title,status,starts_at,verification,source_id FROM items ORDER BY external_id").all()).results;
    const changes = () => db.prepare("SELECT COUNT(*) AS n FROM changes").first("n");
    await page.goto(origin);
    const nav = page.getByRole("navigation"), dialog = page.getByRole("dialog",{name:"Import a calendar"});
    const open = async () => {
      await page.getByRole("main").getByRole("button",{name:"Import calendar",exact:true}).first().click();
      await expect(dialog).toBeVisible();
    };
    const submit = dialog.getByRole("button",{name:"Import calendar",exact:true}), file = dialog.getByLabel("Calendar file",{exact:true});
    await nav.getByRole("button",{name:"Sources",exact:true}).click();
    await expect(page.getByText("University sync is disabled in this workspace.",{exact:false})).toBeVisible();
    await open(); await dialog.getByLabel("Source name",{exact:true}).fill("Local term calendar");
    await file.setInputFiles({name:"original.ics",mimeType:"text/calendar",buffer:ics([["a",firstTitle,"20990110T120000Z"]])});
    await submit.click(); await expect(dialog).toHaveCount(0);
    await nav.getByRole("button",{name:/^Tasks & deadlines/}).click();
    await page.getByRole("button",{name:"Complete "+firstTitle,exact:true}).click();
    await expect(page.getByText(firstTitle,{exact:true})).toHaveCount(0);
    const before = await snapshot();
    expect(before).toHaveLength(1); expect(before[0]).toMatchObject({title:firstTitle,status:"done",verification:"confirmed",starts_at:"2099-01-10T12:00:00.000Z"});
    const beforeChanges = Number(await changes());
    await nav.getByRole("button",{name:"Sources",exact:true}).click(); await open();
    await file.setInputFiles({name:"updated.ics",mimeType:"text/calendar",buffer:ics([["a",firstTitle,"20990108T090000Z"],["b",secondTitle,"20990115T120000Z"]])});
    await submit.click();
    await expect(dialog.getByRole("alert")).toContainText("These events overlap existing calendars.");
    expect(await snapshot()).toEqual(before); expect(await changes()).toBe(beforeChanges);
    expect(await db.prepare("SELECT COUNT(*) AS n FROM sources").first("n")).toBe(1);
    await dialog.getByLabel("Calendar to update").selectOption({label:"Local term calendar"});
    const preview=dialog.getByRole("button",{name:"Preview changes",exact:true});
    await preview.click();await expect(dialog.getByRole("status")).toContainText("New: 1. Updated: 1. Unchanged: 0.");
    expect(await snapshot()).toEqual(before);expect(await changes()).toBe(beforeChanges);expect(imports).toHaveLength(2);
    await dialog.getByRole("button",{name:"Confirm import",exact:true}).click(); await expect(dialog).toHaveCount(0); // retry retained the selected file
    expect(await snapshot()).toEqual([
      {...before[0],starts_at:"2099-01-08T09:00:00.000Z"},
      {id:expect.any(String),title:secondTitle,status:"open",verification:"confirmed",starts_at:"2099-01-15T12:00:00.000Z",source_id:before[0].source_id},
    ]);
    expect(await changes()).toBe(beforeChanges + 2);
    expect(await db.prepare("SELECT COUNT(*) AS n FROM changes WHERE kind='deadline_earlier' AND item_id=?").bind(before[0].id).first("n")).toBe(1);
    expect(await db.prepare("SELECT name,kind FROM sources").all().then(x=>x.results)).toEqual([{name:"Local term calendar",kind:"file"}]);
    await page.reload(); await nav.getByRole("button",{name:/^Tasks & deadlines/}).click();
    await expect(page.getByText(secondTitle,{exact:true})).toBeVisible();
    await expect(page.getByText(firstTitle,{exact:true})).toHaveCount(0);
    await page.getByRole("button",{name:"Done",exact:true}).click(); await expect(page.getByText(firstTitle,{exact:true})).toBeVisible();
    expect(imports).toEqual([{status:200,explicit:false},{status:409,explicit:false},{status:200,explicit:true}]);
    expect(unexpected).toEqual([]);
  } finally { await context.unrouteAll({behavior:"wait"}); db.close(); }
});
