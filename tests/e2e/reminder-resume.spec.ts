import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { defaultPreferences, itemInput, type Snapshot } from "../../packages/core";

test.use({ serviceWorkers: "block" });

test("foreground reminders catch up once after quiet hours without replaying expired deadlines; restart evidence is origin-specific", async ({ context }) => {
  // Both origins are entirely intercepted: no desktop process, server, device, model or OS notification.
  const a = "http://127.0.0.1:39101", b = "http://127.0.0.1:39102", email = "resume@example.test";
  const at = (hours: string) => new Date("2026-12-10T"+hours+":00.000Z");
  const task = (id: string, title: string, time: string) => ({
    ...itemInput.parse({ title, kind:"assignment", course_id:"c", starts_at:at(time).toISOString(), verification:"confirmed" }),
    id, source_id:null, last_verified:null,
  });
  const upcoming = task("upcoming", "After quiet hours", "06:30"), expired = task("expired", "Expired while quiet", "05:50");
  const data: Snapshot = { courses:[{id:"c",name:"Synthetic",code:"SYN",color:"sage"}], items:[upcoming, expired], changes:[], sources:[],
    preferences:{...defaultPreferences, reminders:true, quiet_start:22, quiet_end:7, reminder_hours:6} };
  const expectedTag = `reminded:${email}:${upcoming.id}:${upcoming.starts_at}`;
  const activation = "reminder-changes-since:"+email;
  const dist = path.resolve("dist");
  await context.route("**/*", async route => {
    const { origin, pathname } = new URL(route.request().url());
    if (![a,b].includes(origin)) return route.abort();
    if (pathname === "/api/me") return route.fulfill({ json:{email} });
    if (pathname === "/api/data") return route.fulfill({ json:data });
    if (pathname === "/") return route.fulfill({ path:path.join(dist,"index.html"), contentType:"text/html" });
    if (/^\/assets\/[A-Za-z0-9_.-]+\.(?:js|css)$/.test(pathname))
      return route.fulfill({ path:path.join(dist, pathname.slice(1)), contentType:pathname.endsWith(".js") ? "text/javascript" : "text/css" });
    return route.fulfill({ status:404 });
  });
  const events: { origin:string; tag:string }[] = [];
  await context.exposeBinding("recordSyntheticReminder", ({page}, tag:string) => events.push({origin:new URL(page.url()).origin,tag}));
  await context.addInitScript(() => {
    Object.defineProperty(window,"uniLensDesktop",{ value:{ profile:async () => ({ firstRun:false, language:"en", storageGiB:1, localModel:null }) } });
    class Sink {
      static permission = "granted";
      constructor(_title: string, opts: { tag:string }) {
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
  await expect.poll(() => page.evaluate(k => localStorage.getItem(k), activation)).toBe(String(at("05:10").getTime()));
  await focusCheck(page);
  expect(events).toEqual([]);
  await context.clock.setFixedTime(at("06:00")); // jump past one deadline to exactly 07:00 Berlin
  await focusCheck(page);
  await expect.poll(() => events).toEqual([{ origin:a, tag:expectedTag }]);
  await expect.poll(() => page.evaluate(k => localStorage.getItem(k), expectedTag)).toBe("1");
  for (let i=0;i<8;i++) await focusCheck(page);
  await page.close();
  page = await mounted(a); // new renderer, same origin and browser storage
  await focusCheck(page);
  expect(events).toEqual([{ origin:a, tag:expectedTag }]);
  expect(await page.evaluate(k => localStorage.getItem(k), activation)).toBe(String(at("05:10").getTime()));
  await page.close();

  // Desktop allocates its loopback port per launch. Do not equate origin-local receipts
  // with cross-origin/native persistence or encode duplicate delivery as the desired contract.
  page = await mounted(b);
  await focusCheck(page);
  const onNewOrigin = events.filter(e => e.origin===b);
  expect(onNewOrigin.length).toBeLessThanOrEqual(1);
  expect(onNewOrigin.every(e => e.tag===expectedTag)).toBe(true);
  test.info().annotations.push({type:"origin-change observation",description:
    onNewOrigin.length ? "The still-eligible reminder was announced again on the second origin." : "No second announcement was observed."});
  await context.clock.setFixedTime(at("06:45"));
  await focusCheck(page);
  expect(events.filter(e => e.origin===b)).toEqual(onNewOrigin); // both now past due, no delayed burst
});
