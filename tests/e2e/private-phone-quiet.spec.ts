import path from "node:path";
import { expect, test } from "@playwright/test";
import { hash } from "../../apps/api/security";
import { openD1Database } from "../../apps/desktop/d1-adapter.mjs";
import { readPrivateWorkspace } from "../../apps/desktop/private-read-adapter";

test.use({ serviceWorkers: "block" });

test("reading an upcoming deadline change stays silent across quiet hours and reconnect", async ({ context, page }) => {
  // Every request is intercepted: a built renderer, an in-process adapter and a disposable DB, not a paired phone.
  const origin = "http://127.0.0.1:39112", token = "uld_" + "3".repeat(64);
  const db = openD1Database(":memory:", { migrationsDir: path.resolve("migrations") });
  const date = "2026-12-10T06:15:00.000Z", changed = "2026-12-10T05:55:00.000Z";
  const title = "Synthetic morning deadline", changeTitle = "Synthetic earlier deadline";
  const courses = "/api/device-sync/snapshot?kind=courses", items = "/api/device-sync/snapshot?kind=items", changes = "/api/device-sync/changes?after=0";
  const requests: string[] = [], unexpected: string[] = [], signals: string[] = [];
  try {
    await db.batch([
      db.prepare("INSERT INTO users(id,email,password_hash,salt,created_at) VALUES ('u','quiet@example.test','hash','salt',?)").bind(changed),
      db.prepare("INSERT INTO preferences(user_id,reminders,quiet_start,quiet_end) VALUES ('u',1,22,7)"),
      db.prepare("INSERT INTO items(id,user_id,title,kind,starts_at,status,verification,description) VALUES ('i','u',?,'assignment',?,'open','confirmed','private fixture note')").bind(title,date),
      db.prepare("INSERT INTO changes(id,user_id,item_id,title,kind,created_at) VALUES ('d','u','i',?,'deadline_earlier',?)").bind(changeTitle,changed),
      db.prepare("INSERT INTO paired_devices(id,user_id,device_name,token_hash,scope,created_at,expires_at) VALUES ('p','u','Synthetic',?,'read_only','2000-01-01','2099-01-01')").bind(await hash(token)),
    ]);
    await context.exposeFunction("notePhoneSignal", (kind: string) => { signals.push(kind); });
    await context.addInitScript(() => {
      const signal = (kind: string) => (window as unknown as { notePhoneSignal(s:string):Promise<void> }).notePhoneSignal(kind);
      class NotificationSink {
        static permission = "granted";
        static async requestPermission() { await signal("permission prompt"); return "granted"; }
        constructor() { void signal("notification"); }
      }
      Object.defineProperty(window, "Notification", { value: NotificationSink });
      if ("serviceWorker" in navigator) Object.defineProperty(navigator.serviceWorker, "register", { value: async () => {
        await signal("worker registration"); throw Error("disabled in fixture");
      } });
    });
    await context.route("**/*", async route => {
      const req = route.request(), u = new URL(req.url()), target = u.pathname + u.search;
      if (u.origin === origin && u.pathname.startsWith("/api/")) {
        requests.push(req.method() + " " + target);
        const res = await readPrivateWorkspace({ method:req.method(), target, headers: new Headers(await req.allHeaders()) },
          { enabled: true, db: db as unknown as D1Database }); // test-only, no server or gateway
        return route.fulfill({ status:res.status, headers:Object.fromEntries(res.headers), body:await res.text() });
      }
      if (u.origin === origin && u.pathname === "/") return route.fulfill({path:path.resolve("dist/index.html"), contentType:"text/html"});
      if (u.origin === origin && /^\/assets\/[\w.-]+\.(?:css|js)$/.test(u.pathname)) return route.fulfill({
        path:path.resolve("dist", u.pathname.slice(1)), contentType:u.pathname.endsWith(".js") ? "text/javascript" : "text/css" });
      if (u.origin === origin && u.pathname === "/icon.svg") return route.fulfill({path:path.resolve("dist/icon.svg"), contentType:"image/svg+xml"});
      if (u.origin === origin && /^\/fonts\/[\w.-]+\.woff2$/.test(u.pathname)) return route.fulfill({path:path.join(path.resolve("dist"),u.pathname.slice(1)), contentType:"font/woff2"});
      unexpected.push(u.origin === origin ? u.pathname : "external request"); return route.abort();
    });
    await page.clock.install({ time:new Date("2026-12-10T05:58:00Z") }); // 06:58 Berlin; the dated item is 17 minutes away.
    await page.goto(origin + "/?device=1");
    const field = page.getByLabel("Pairing token", { exact:true });
    async function connect() {
      await field.fill(token); await page.getByRole("button", {name:"Read workspace"}).click();
      await expect(page.getByText("No records on this page.")).toBeVisible();
    }
    await connect();
    await page.getByRole("button", {name:"Dated items"}).click();
    await expect(page.getByRole("listitem")).toContainText(title);
    await page.getByRole("button", {name:"Changes", exact:true}).click();
    await expect(page.getByRole("listitem")).toContainText("Deadline moved earlier");
    await expect(page.getByText(changeTitle)).toBeVisible();
    await page.clock.fastForward(3 * 60_000); // 07:01 Berlin; no automatic alert, ack, polling or account bootstrap.
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect(page.getByText(changeTitle)).toBeVisible();
    await page.reload(); await expect(field).toHaveValue("");
    await connect(); await page.getByRole("button", {name:"Changes", exact:true}).click();
    await expect(page.getByText(changeTitle)).toBeVisible();
    await expect(page.getByRole("button", { name: "Disconnect" })).toHaveAccessibleDescription(
      "Disconnect clears this tab only. To invalidate the token, revoke the device in UniLens Settings under Paired devices.",
    );
    await page.getByRole("button", {name:"Disconnect"}).click();
    await expect(page.getByText(changeTitle)).toHaveCount(0);
    expect(await page.evaluate(() => [localStorage.length,sessionStorage.length])).toEqual([0,0]);
    expect(requests).toEqual([courses,items,changes,courses,changes].map(s => "GET " + s));
    expect(unexpected).toEqual([]); expect(signals).toEqual([]);
    expect(await db.prepare("SELECT COUNT(*) AS n FROM device_sync_acks").first("n")).toBe(0);
  } finally { await context.unrouteAll({ behavior:"wait" }); db.close(); }
});
