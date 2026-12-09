import path from "node:path";
import { randomBytes } from "node:crypto";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { messages } from "../../apps/web/src/i18n";
import { app } from "../../apps/api/index";
import { openD1Database } from "../../apps/desktop/d1-adapter.mjs";

const catalogue: Record<string,{de:string;vi:string}> = JSON.parse(readFileSync(path.resolve("apps/web/src/locales.json"),"utf8"));
test.use({ serviceWorkers:"block", viewport:{ width:320, height:720 } });
async function tabTo(page: Page, target: Locator, key = "Tab") {
  await expect(target).toBeVisible();
  for (let i=0;i<80;i++) {
    if (await target.evaluate(el => el === document.activeElement)) return;
    await page.keyboard.press(key);
  }
  await expect(target).toBeFocused();
}

for (const language of ["en","de","vi"] as const) test(`My courses previews, confirms or refuses semester archive and preserves individual reopening (${language})`, async ({ page, context }) => {
  const origin = "http://127.0.0.1:39104", dist = path.resolve("dist");
  const db = openD1Database(":memory:", {migrationsDir:path.resolve("migrations")});
  const t = (text: string, ...args: string[]) => (language === "en" ? text : catalogue[text][language]).replace(/\{(\d+)\}/g, (_,index) => args[Number(index)]);
  const email = "course-archive@example.test";
  const env = {DB:db as unknown as D1Database, APP_ORIGIN:origin,
    SESSION_SECRET:randomBytes(32).toString("hex"), FEED_SECRET:randomBytes(32).toString("hex"),
    ASSETS:{fetch:() => {throw Error("No network");}} as unknown as Fetcher };
  try {
    const signed = await app.request(origin+"/api/auth/register",{method:"POST",headers:{Origin:origin,"Content-Type":"application/json"},
      body:JSON.stringify({email,password:"test-only-password"})},env);
    expect(signed.ok).toBe(true);
    await context.addCookies([{name:"session",value:signed.headers.get("set-cookie")!.split(";")[0].slice(8),url:origin,httpOnly:true,sameSite:"Strict"}]);
    const owner = await db.prepare("SELECT id FROM users WHERE email=?").bind(email).first("id");
    await db.batch([
      db.prepare("INSERT INTO preferences(user_id,language) VALUES (?,?)").bind(owner,language),
      db.prepare("INSERT INTO courses(id,user_id,name,code,color) VALUES ('winter',?,'Methods','WS','sage'),('summer',?,'Methods','SS','blue')").bind(owner,owner),
      db.prepare("INSERT INTO items(id,user_id,course_id,title,kind,starts_at,verification) VALUES ('task',?,'winter','Winter assignment','assignment','2030-01-01T13:00:00.000Z','confirmed')").bind(owner),
    ]);
    let refuse = true, holdBatch = false, loseReply = false, releaseBatch!:()=>void;
    const batchBodies:{archived:boolean;selection:{id:string;expectedArchivedAt:null}[]}[] = [];
    const batchStatuses:number[] = [];
    const writes: string[] = [];
    const transitions: unknown[] = [];
    await page.route("**/*",async route => {
      const req = route.request(), url = new URL(req.url());
      if (url.origin !== origin) return route.abort();
      if (url.pathname.startsWith("/api/")) {
        if (!["GET","HEAD"].includes(req.method())) writes.push(url.pathname);
        if (url.pathname.endsWith("/archive-batch")) {
          batchBodies.push(req.postDataJSON());
          if (holdBatch) await new Promise<void>(r=>{releaseBatch=r;});
        }
        if (url.pathname.endsWith("/archive")) {
          transitions.push([url.pathname,req.postDataJSON()]);
          if (refuse) return route.fulfill({status:503,json:{error:"Unavailable"}});
        }
        const res = await app.request(req.url(),{method:req.method(),headers:await req.allHeaders(), body:req.postData() ?? undefined},env);
        if (url.pathname.endsWith("/archive-batch")) {
          batchStatuses.push(res.status);
          if (loseReply) return route.abort(); // real commit happened, but the browser cannot know
        }
        return route.fulfill({status:res.status,headers:Object.fromEntries(res.headers),body:await res.text()});
      }
      if (url.pathname === "/") return route.fulfill({path:path.join(dist,"index.html"),contentType:"text/html"});
      if (/^\/assets\/[A-Za-z0-9_.-]+\.(js|css)$/.test(url.pathname)) return route.fulfill({path:path.join(dist,url.pathname.slice(1)),
        contentType:url.pathname.endsWith(".js") ? "text/javascript" : "text/css"});
      return route.fulfill({status:404});
    });
    async function courses() {
      await tabTo(page,page.getByRole("button",{name:t("Open navigation")}));
      await page.keyboard.press("Enter");
      await tabTo(page,page.getByRole("navigation").getByRole("button",{name:messages[language].courses}),"Shift+Tab");
      await page.keyboard.press("Enter");
    }
    await page.goto(origin);
    await expect(page.getByText(t("PERSONAL WORKSPACE"),{exact:true})).toBeVisible();
    await courses();
    const btn = (name:string) => page.getByRole("button",{name,exact:true});
    const active = btn(t("Active courses")), archived = btn(t("Archived courses"));
    const winter = page.getByRole("article",{name:"Methods (WS)",exact:true}), summer = page.getByRole("article",{name:"Methods (SS)",exact:true});
    const save = btn(t("Archive course: {0}","Methods (WS)"));
    await expect(active).toHaveAttribute("aria-pressed","true");
    const preview = btn(t("Preview semester rollover")), dialog = page.getByRole("dialog",{name:t("Preview semester rollover")});
    const writesBefore = [...writes];
    await tabTo(page,preview); await page.keyboard.press("Enter");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("status")).toHaveText(t("Courses in this preview: {0}","0"));
    const pick = (code:string) => dialog.getByRole("checkbox",{name:"Methods ("+code+")",exact:true});
    await tabTo(page,pick("WS")); await page.keyboard.press("Space");
    await expect(dialog.getByRole("listitem")).toHaveText("Methods (WS) · " + t("Linked assignments: {0}","1"));
    await tabTo(page,pick("SS")); await page.keyboard.press("Space");
    await expect(dialog.getByRole("status")).toHaveText(t("Courses in this preview: {0}","2"));
    await expect(dialog.getByRole("listitem").filter({hasText:"(SS)"})).toHaveText("Methods (SS) · " + t("Linked assignments: {0}","0"));
    const reviewButton=dialog.getByRole("button",{name:t("Review archive selection")});
    const confirmation=page.getByRole("dialog",{name:t("Confirm course archive")});
    const cancel=confirmation.getByRole("button",{name:t("Cancel")});
    const confirm=confirmation.getByRole("button",{name:t("Archive selected courses ({0})","2")});
    await expect(dialog.getByRole("button",{name:t("Archive selected courses ({0})","2")})).toHaveCount(0);
    await tabTo(page,reviewButton); await page.keyboard.press("Enter");
    await expect(cancel).toBeFocused(); await expect(confirm).toBeVisible();
    await page.keyboard.press("Enter"); await expect(reviewButton).toBeFocused();
    await page.keyboard.press("Enter"); await expect(cancel).toBeFocused();
    await page.keyboard.press("Escape"); await expect(preview).toBeFocused();
    expect(batchBodies).toEqual([]);
    await page.keyboard.press("Enter"); await expect(pick("WS")).not.toBeChecked();
    expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await page.keyboard.press("Escape"); await expect(dialog).toHaveCount(0); await expect(preview).toBeFocused();
    await page.keyboard.press("Enter"); await expect(pick("WS")).not.toBeChecked();
    await expect(dialog.getByRole("listitem")).toHaveCount(0);
    await tabTo(page,dialog.getByRole("button",{name:t("Close")})); await page.keyboard.press("Enter");
    await expect(dialog).toHaveCount(0); await expect(preview).toBeFocused();
    expect(writes).toEqual(writesBefore);
    expect(await db.prepare("SELECT count(*) AS n FROM courses WHERE user_id=? AND archived_at IS NULL").bind(owner).first("n")).toBe(2);
    await tabTo(page,save); await page.keyboard.press("Enter");
    await expect(page.getByRole("alert")).toContainText(t("Could not confirm the change. Check the course list before trying again.")); await expect(save).toBeFocused();
    await expect(winter).toBeVisible(); await expect(summer).toBeVisible();
    refuse = false;
    await page.keyboard.press("Enter"); await expect(winter).toHaveCount(0); await expect(summer).toBeVisible();
    await expect(page.getByRole("status")).toContainText(t("{0} is now in Archived courses.","Methods"));
    await expect(archived).toBeFocused(); await page.keyboard.press("Enter");
    await expect(archived).toHaveAttribute("aria-pressed","true"); await expect(winter.getByText(t("Archived course"),{exact:true})).toBeVisible();
    await expect(summer).toHaveCount(0);
    const writesAfterArchive = [...writes];
    await tabTo(page,preview); await page.keyboard.press("Enter");
    await expect(pick("WS")).toHaveCount(0); await expect(pick("SS")).not.toBeChecked();
    await page.keyboard.press("Escape"); await expect(dialog).toHaveCount(0);
    expect(writes).toEqual(writesAfterArchive);
    const widthFits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
    expect(await widthFits()).toBe(true);
    await tabTo(page,winter.getByRole("button",{name:t("View coursework")})); await page.keyboard.press("Enter");
    await expect(page.getByText("Winter assignment",{exact:true})).toBeVisible(); // not globally hidden
    await page.reload(); await courses();
    await expect(active).toHaveAttribute("aria-pressed","true"); await expect(winter).toHaveCount(0);
    await tabTo(page,archived); await page.keyboard.press("Enter");
    await tabTo(page,btn(t("Reopen course: {0}","Methods (WS)"))); await page.keyboard.press("Enter");
    await expect(page.getByText(t("No archived courses."),{exact:true})).toBeVisible();
    await expect(active).toBeFocused(); await page.keyboard.press("Enter");
    await expect(winter).toBeVisible(); await expect(summer).toBeVisible(); expect(await widthFits()).toBe(true);
    expect(transitions).toEqual([true,true,false].map(archived=>["/api/courses/winter/archive",{archived}]));
    async function reviewBoth() {
      await tabTo(page,preview); await page.keyboard.press("Enter");
      for (const code of ["WS","SS"]) { await tabTo(page,pick(code)); await page.keyboard.press("Space"); }
      await tabTo(page,reviewButton); await page.keyboard.press("Enter"); await expect(cancel).toBeFocused();
      await expect(confirmation.getByRole("listitem")).toHaveText([/Methods/,/Methods/]);
    }
    // A second synthetic session changes one selected course after preview.
    await reviewBoth();
    await db.prepare("UPDATE courses SET archived_at='2030-01-01T00:00:00.000Z' WHERE id='summer'").run();
    await tabTo(page,confirm); await page.keyboard.press("Enter");
    await expect(confirmation.getByRole("alert")).toHaveText(t("This selection changed. No courses were archived by this request. Reload the page before reviewing again."));
    await expect(confirm).toHaveCount(0); await expect(confirmation.getByRole("button",{name:t("Close")})).toBeFocused();
    expect(await db.prepare("SELECT archived_at FROM courses WHERE id='winter'").first("archived_at")).toBeNull();
    await page.keyboard.press("Enter"); await expect(preview).toBeFocused();
    await page.reload(); await courses();
    await tabTo(page,archived); await page.keyboard.press("Enter");
    await tabTo(page,btn(t("Reopen course: {0}","Methods (SS)"))); await page.keyboard.press("Enter");
    await expect(active).toBeFocused(); await page.keyboard.press("Enter");
    await reviewBoth(); await tabTo(page,confirm);
    holdBatch=true;
    try {
      await page.keyboard.press("Enter"); await expect(confirmation.getByRole("status")).toHaveText(t("Archiving selected courses…"));
      await page.keyboard.press("Space"); await page.keyboard.press("Escape"); await expect(confirmation).toBeVisible();
    } finally {holdBatch=false;releaseBatch?.();}
    await expect(confirmation).toHaveCount(0); await expect(preview).toBeFocused();
    await expect(page.getByRole("status")).toHaveText(t("Courses archived: {0}. You can reopen them individually in Archived courses.","2"));
    expect(batchStatuses).toEqual([409,200]);
    expect(batchBodies).toHaveLength(2);
    for(const body of batchBodies) {
      expect(body.archived).toBe(true);
      expect(body.selection.map(c=>c.id).sort()).toEqual(["summer","winter"]);
      expect(body.selection.every(c=>c.expectedArchivedAt===null)).toBe(true);
    }
    await expect(winter).toHaveCount(0); await expect(summer).toHaveCount(0);
    await tabTo(page,archived); await page.keyboard.press("Enter"); await expect(winter).toBeVisible(); await expect(summer).toBeVisible();
    await tabTo(page,btn(t("Reopen course: {0}","Methods (WS)"))); await page.keyboard.press("Enter");
    await expect(winter).toHaveCount(0); await expect(summer).toBeVisible();
    if (language === "en") {
      await tabTo(page,preview); await page.keyboard.press("Enter"); await tabTo(page,pick("WS")); await page.keyboard.press("Space");
      await tabTo(page,reviewButton); await page.keyboard.press("Enter"); await expect(cancel).toBeFocused();
      loseReply=true;
      await tabTo(page,confirmation.getByRole("button",{name:t("Archive selected courses ({0})","1")})); await page.keyboard.press("Enter");
      await expect(confirmation.getByRole("alert")).toHaveText(t("The archive result could not be confirmed. Reload the page and check Archived courses before trying again."));
      await expect(confirmation.getByRole("button")).toHaveCount(1);
      await expect(confirmation.getByRole("button",{name:t("Close")})).toBeFocused();
      await page.keyboard.press("Enter"); await expect(preview).toBeFocused();
      expect(batchStatuses).toEqual([409,200,200]); expect(batchBodies).toHaveLength(3);
      expect(await db.prepare("SELECT count(*) AS n FROM courses WHERE user_id=? AND archived_at IS NOT NULL").bind(owner).first("n")).toBe(2);
    }
    expect(await db.prepare("SELECT course_id, starts_at FROM items WHERE id='task'").first()).toEqual({course_id:"winter",starts_at:"2030-01-01T13:00:00.000Z"});
  } finally { await page.unrouteAll({behavior:"wait"}); db.close(); }
});
