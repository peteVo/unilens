import path from "node:path";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import { randomBytes } from "node:crypto";
import { app } from "../../apps/api/index";
import { openD1Database } from "../../apps/desktop/d1-adapter.mjs";
import { expect, test, type Page } from "@playwright/test";
import { defaultPreferences, itemInput, type Snapshot } from "../../packages/core";

test.use({ serviceWorkers: "block" });

test("foreground reminders catch up once after quiet hours without replaying expired deadlines; a desktop restart on another origin does not repeat delivery", async ({ context }) => {
  // Both origins are entirely intercepted: no desktop process, server, device, model or OS notification.
  const a = "http://127.0.0.1:39101", b = "http://127.0.0.1:39102", email = "resume@example.test";
  const at = (hours: string) => new Date("2026-12-10T"+hours+":00.000Z");
  const task = (id: string, title: string, time: string) => ({
    ...itemInput.parse({ title, kind:"assignment", course_id:"c", starts_at:at(time).toISOString(), verification:"confirmed" }),
    id, source_id:null, last_verified:null,
  });
  const upcoming = task("upcoming", "After quiet hours", "06:30"), expired = task("expired", "Expired while quiet", "05:50");
  const tomorrow = { ...task("tomorrow", "Second morning", "06:30"), starts_at:"2026-12-11T06:30:00.000Z" };
  const data: Snapshot = { courses:[{id:"c",name:"Synthetic",code:"SYN",color:"sage"}], items:[upcoming, expired, tomorrow], changes:[], sources:[],
    preferences:{...defaultPreferences, reminders:true, quiet_start:22, quiet_end:7, reminder_hours:6} };
  const expectedTag = `reminded:${email}:${upcoming.id}:${upcoming.starts_at}`;
  const scratch = await mkdtemp(path.join(os.tmpdir(), "unilens-reminder-resume-"));
  const open = () => openD1Database(path.join(scratch, "fixture.db"), { migrationsDir: path.resolve("migrations") });
  let db = open();
  let finishClaim: (() => void) | undefined;
  try {
    const env = {
      get DB() { return db as unknown as D1Database; }, APP_ORIGIN: a, DESKTOP_REMINDER_RECEIPTS: true,
      SESSION_SECRET: randomBytes(32).toString("hex"), FEED_SECRET: randomBytes(32).toString("hex"),
      ASSETS: { fetch: () => { throw Error("not used"); } } as unknown as Fetcher,
    };
    const signedIn = await app.request(a+"/api/auth/register", {method:"POST",
      headers:{"Origin":a, "Content-Type":"application/json"}, body:JSON.stringify({ email, password:"not-a-real-password" })}, env);
    expect(signedIn.ok).toBe(true);
    const cookie = signedIn.headers.get("set-cookie")!.split(";")[0].slice("session=".length);
    await context.addCookies([{ name:"session", value:cookie, url:a, sameSite:"Strict", httpOnly:true }]);
    await db.prepare("INSERT INTO preferences(user_id,reminders) SELECT id,1 FROM users WHERE email=?").bind(email).run();
    const receipts = async () => (await db.prepare("SELECT digest FROM desktop_reminder_receipts").all()).results;
    const since = () => db.prepare("SELECT desktop_reminder_since FROM preferences").first("desktop_reminder_since");
    const dist = path.resolve("dist");
    let unavailable = false, refusedRequests = 0, pauseClaim = false;
    let releaseCount = 0;
    const ops: string[] = [];
    await context.route("**/*", async route => {
      const { origin, pathname } = new URL(route.request().url());
      if (![a,b].includes(origin)) return route.abort();
      if (["/api/me", "/api/preferences", "/api/desktop/reminders"].includes(pathname)) {
        const req = route.request();
        const op = pathname === "/api/desktop/reminders" ? req.postDataJSON().op : null;
        if (op) ops.push(op);
        if (unavailable && pathname === "/api/desktop/reminders") { refusedRequests++; return route.fulfill({ status:503 }); }
        const response = await app.request(req.url(), { method:req.method(), headers:await req.allHeaders(), body:req.postData() ?? undefined }, {...env, APP_ORIGIN:origin});
        if (pathname === "/api/preferences" && response.ok) data.preferences = req.postDataJSON();
        if (op === "claim" && pauseClaim && response.ok) {
          pauseClaim = false;
          await new Promise<void>(resolve => { finishClaim = resolve; });
        }
        if (op === "release" && response.ok) releaseCount++;
        return route.fulfill({status:response.status, headers:Object.fromEntries(response.headers), body:await response.text()});
      }
      if (pathname === "/api/data") return route.fulfill({ json:data });
      if (pathname === "/") return route.fulfill({ path:path.join(dist,"index.html"), contentType:"text/html" });
      if (/^\/assets\/[A-Za-z0-9_.-]+\.(?:js|css)$/.test(pathname))
        return route.fulfill({ path:path.join(dist, pathname.slice(1)), contentType:pathname.endsWith(".js") ? "text/javascript" : "text/css" });
      return route.fulfill({ status:404 });
    });
    const events: { origin:string; tag:string }[] = [];
    await context.exposeBinding("recordSyntheticReminder", ({page}, tag:string) => events.push({origin:new URL(page.url()).origin,tag}));
    await context.addInitScript(() => {
      Object.defineProperty(window,"uniLensDesktop",{ value:{
        profile:async () => ({ firstRun:false, language:"en", storageGiB:1, localModel:null }),
        diagnostics:async () => null, modelStatus:async () => { throw Error("not used"); },
        modelTransfer:async () => null, cloudStatus:async () => ({available:false,stored:false,connected:false,model:""}),
      } });
      class Sink {
        static get permission() { return document.documentElement.dataset.blockAlerts ? "denied" : "granted"; }
        static async requestPermission() { return this.permission; }
        constructor(_title: string, opts: { tag:string }) {
          if (document.documentElement.dataset.refuseAlert === "yes") {
            document.documentElement.dataset.observedRefusal = "yes"; throw Error("synthetic delivery refusal");
          }
          const sink = window as unknown as { lastSyntheticSignal?: Promise<void>; recordSyntheticReminder(tag:string):Promise<void> };
          sink.lastSyntheticSignal = sink.recordSyntheticReminder(opts.tag);
        }
      }
      Object.defineProperty(window,"Notification",{ value:Sink });
    });
    async function mounted(origin: string) {
      const page = await context.newPage();
      await page.goto(origin);
      await expect(page.getByText("PERSONAL WORKSPACE", { exact:true })).toBeVisible();
      await page.getByRole("navigation").getByRole("button", { name:/^Tasks & deadlines/ }).click();
      await expect(page.getByText(upcoming.title,{exact:true})).toBeVisible(); // account snapshot/preferences have rendered
      return page;
    }
    async function focusCheck(page: Page) {
      await page.evaluate(async key => {
        window.dispatchEvent(new Event("focus"));
        // Wait behind the hook's real queued check, without bypassing browser Web Locks.
        await navigator.locks.request(key, () => undefined);
        await (window as unknown as { lastSyntheticSignal?: Promise<void> }).lastSyntheticSignal;
      }, "gobbler-reminders:"+email);
    }

    await context.clock.setFixedTime(at("05:10")); // 06:10 Berlin, already inside both lead windows but quiet
    let page = await mounted(a);
    await expect.poll(since).toEqual(expect.any(Number));
    let activated = await since();
    await focusCheck(page);
    expect(events).toEqual([]);
    expect(await receipts()).toEqual([]);
    const claims = () => ops.filter(op => op === "claim").length;
    const previousClaims = claims();
    await page.evaluate(() => { document.documentElement.dataset.blockAlerts = "yes"; });
    await context.clock.setFixedTime(at("06:00")); // jump past one deadline to exactly 07:00 Berlin
    await focusCheck(page); expect(claims()).toBe(previousClaims);
    unavailable = true;
    await page.evaluate(() => { delete document.documentElement.dataset.blockAlerts; });
    await focusCheck(page); // unavailable ledger: do not fall back to origin storage and announce anyway
    expect(events).toEqual([]); expect(await receipts()).toEqual([]);
    expect(refusedRequests).toBeGreaterThan(0);
    unavailable = false;
    // Reserve in the real SQLite-backed API, but hold the renderer's response across
    // the user's opt-out. Cleanup must not send an alert or leave a stale reservation.
    pauseClaim = true;
    await page.evaluate(() => { window.dispatchEvent(new Event("focus")); });
    await expect.poll(() => !!finishClaim).toBe(true);
    await expect.poll(async () => (await receipts()).length).toBe(1);
    await page.getByRole("navigation").getByRole("button", {name:"Settings", exact:true}).click();
    await page.getByRole("button", {name:"Disable reminders", exact:true}).click();
    const enable = page.getByRole("button", {name:"Enable foreground reminders", exact:true});
    await expect(enable).toBeVisible();
    finishClaim!();
    await expect.poll(receipts).toEqual([]);
    expect(releaseCount).toBeGreaterThan(0);
    expect(events).toEqual([]);

    const beforeReenable = releaseCount;
    await page.evaluate(() => { document.documentElement.dataset.refuseAlert = "yes"; });
    await enable.click();
    await expect.poll(since).toEqual(expect.any(Number));
    activated = await since();
    await focusCheck(page);
    await expect.poll(() => page.evaluate(() => document.documentElement.dataset.observedRefusal)).toBe("yes");
    await expect.poll(() => releaseCount).toBeGreaterThan(beforeReenable);
    await expect.poll(receipts).toEqual([]); // known failed delivery releases just its reservation
    expect(events).toEqual([]);
    await page.evaluate(() => { delete document.documentElement.dataset.refuseAlert; });
    await focusCheck(page);
    await expect.poll(() => events).toEqual([{ origin:a, tag:expectedTag }]);
    const saved = await receipts();
    expect(saved).toEqual([{ digest:expect.stringMatching(/^[0-9a-f]{64}$/) }]);
    for (let i=0;i<8;i++) await focusCheck(page);
    await page.close();
    page = await mounted(a); // new renderer, same origin and browser storage
    await focusCheck(page);
    expect(events).toEqual([{ origin:a, tag:expectedTag }]);
    expect(await since()).toBe(activated);
    await page.close();

    // Fresh SQLite connection and fresh renderer origin; the session cookie is host-scoped.
    db.close(); db = open();
    page = await mounted(b);
    await focusCheck(page);
    expect(events).toEqual([{ origin:a, tag:expectedTag }]);
    expect(await receipts()).toEqual(saved);
    expect(await since()).toBe(activated);
    await context.clock.setFixedTime(at("06:45"));
    await focusCheck(page);
    expect(events).toEqual([{ origin:a, tag:expectedTag }]);
    // A renderer left open overnight and another tab resume together after quiet hours.
    await context.clock.setFixedTime(new Date("2026-12-11T05:55:00Z"));
    const other = await mounted(b);
    await Promise.all([focusCheck(page), focusCheck(other)]);
    expect(events).toHaveLength(1);
    await context.clock.setFixedTime(new Date("2026-12-11T06:01:00Z"));
    await Promise.all([focusCheck(page), focusCheck(other)]);
    await expect.poll(() => events).toEqual([
      { origin:a, tag:expectedTag },
      { origin:b, tag:`reminded:${email}:${tomorrow.id}:${tomorrow.starts_at}` },
    ]);
    expect(await receipts()).toHaveLength(2);
    await other.close();
    expect(await page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith("remind")))).toEqual([]);
  } finally {
    finishClaim?.(); await context.unrouteAll({behavior:"wait"}); db.close(); await rm(scratch,{recursive:true,force:true});
  }
});
