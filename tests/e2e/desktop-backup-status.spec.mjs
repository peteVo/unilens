import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { startDesktopBackups } from "../../apps/desktop/background.mjs";
import { defaultPreferences } from "../../packages/core/index.ts";

test.use({ serviceWorkers:"block", timezoneId:"UTC", locale:"en-GB" });
test("unavailable monitoring does not erase a verified backup; a failed manual attempt can be retried", async ({page,context}) => {
  const origin = "http://127.0.0.1:39116", dist = path.resolve("dist");
  const scratch = await mkdtemp(path.join(os.tmpdir(),"unilens-synthetic-backup-status-"));
  const before = Date.parse("2030-10-05T09:00:00Z");
  let now = before, fail = false, unavailable = false, historical = false;
  const writes = [], workspaceCalls = [];
  // The scheduler's state machine is real; the "backup" stores only a timestamp in memory.
  const job = startDesktopBackups({directory:scratch, now:()=>now,
    db:{ prepare:()=>({first:async () => ({present:1})}) },
    async createBackup() { if (fail) throw Error("Synthetic refusal"); writes.push(now); },
  });
  try {
    await job.check(); expect(writes).toEqual([before]);
    await page.clock.setFixedTime(new Date(now));
    await context.exposeFunction("syntheticBackup",() => job.check(true));
    await context.addInitScript(() => Object.defineProperty(window,"uniLensDesktop",{value:{
      profile:async () => ({firstRun:false,language:"en",localModel:null,storageGiB:1}), backUp:() => window.syntheticBackup(),
      diagnostics:async () => null, modelStatus:async () => {throw Error("unavailable");},modelTransfer:async () => null,
      cloudStatus:async () => ({available:false,stored:false,connected:false,model:""}),
    }}));
    await context.route("**/*", async route => {
      const u = new URL(route.request().url());
      if (u.origin !== origin) return route.abort();
      if (u.pathname === "/") return route.fulfill({path:path.join(dist,"index.html"),contentType:"text/html"});
      if (/^\/assets\/[\w.-]+\.(js|css)$/.test(u.pathname)) return route.fulfill({path:path.join(dist,u.pathname.slice(1)),
        contentType:u.pathname.endsWith(".js")?"text/javascript":"text/css"});
      if (u.pathname === "/local-status") return unavailable ? route.fulfill({status:503}) : route.fulfill({
        json:historical ? {...job.status(),last_backup_origin:"recorded_on_disk",backup_failed:true,
          backup_history_issues:{daily:"clock",manual:null,legacy:"history"}} : job.status(),
      });
      if (route.request().method() !== "GET") workspaceCalls.push(u.pathname);
      const fixtures = {"/api/me":{email:"backup-status@example.test"}, "/api/data":{courses:[],items:[],changes:[],sources:[],preferences:defaultPreferences},
        "/api/devices/profile":{enabled:false},"/api/devices":{devices:[]},"/api/materials/candidates":[]};
      return u.pathname in fixtures ? route.fulfill({json:fixtures[u.pathname]}) : route.fulfill({status:404});
    });
    await page.goto(origin); await page.getByRole("navigation").getByRole("button",{name:"Settings",exact:true}).click();
    const panel = page.getByRole("region",{name:"Local monitoring",exact:true});
    const storage = page.getByRole("region",{name:"Desktop storage",exact:true}), backup = storage.getByRole("button",{name:"Back up now"});
    await expect(storage.getByText("UniLens keeps up to seven daily backups and seven manual backups separately. Existing backup folders are left in place.",{exact:true})).toBeVisible();
    await expect(storage.getByText("Backups use disk space outside your workspace limit. Keep enough free space for another full backup.",{exact:true})).toBeVisible();
    const verified = panel.getByText(/Last verified local backup:/);
    await expect(verified).toContainText("09:00");
    await expect(panel.getByText(/Latest daily backup:/)).toContainText("09:00");
    await expect(panel.getByText(/Latest manual backup:/)).toHaveCount(0);
    async function refresh() {
      const read = page.waitForResponse(response => new URL(response.url()).pathname === "/local-status");
      await page.evaluate(() => window.dispatchEvent(new Event("focus"))); await read;
    }
    unavailable = true; await refresh();
    await expect(panel.getByRole("status")).toHaveText("Desktop backup status is unavailable. No backup result could be checked.");
    await expect(panel.getByText("No automatic backup has been verified yet.")).toHaveCount(0);
    await expect(panel.getByText(/Last reported verified backup:/)).toContainText("09:00");
    expect(writes).toEqual([before]);
    unavailable = false; fail = true; now += 5*60_000;
    await backup.click(); await expect(storage.getByRole("status")).toHaveText("The local backup could not be verified.");
    await refresh(); await expect(verified).toContainText("09:00");
    await expect(panel.getByRole("status")).toContainText("The last backup attempt failed.");
    expect(writes).toEqual([before]); expect(job.status().last_backup).toBe(new Date(before).toISOString());
    fail = false; now += 5*60_000;
    await backup.click(); await expect(storage.getByRole("status")).toHaveText("Local backup verified.");
    await refresh(); await expect(verified).toContainText("09:10");
    await expect(panel.getByText(/Latest daily backup:/)).toContainText("09:00");
    await expect(panel.getByText(/Latest manual backup:/)).toContainText("09:10");
    await expect(panel.getByText(/The last backup attempt failed/)).toHaveCount(0);
    expect(writes).toEqual([before,now]); expect(workspaceCalls).toEqual([]);
    historical = true; await refresh();
    await expect(panel.getByText(/Last recorded backup: .*Its files were not reverified on startup/)).toContainText("09:10");
    await expect(verified).toHaveCount(0);
    await expect(panel.getByRole("status")).toContainText("Daily backups are paused because a copy is dated in the future.");
    await expect(panel.getByText("Some older backup folders could not be confirmed. UniLens left them in place.")).toBeVisible();
    await expect(panel.getByText(/Check free disk space/)).toHaveCount(0);
    unavailable = true; await refresh();
    await expect(panel.getByText(/Last reported backup record: .*Its files were not reverified/)).toBeVisible();
    await expect(panel.getByText(/Last reported verified backup:/)).toHaveCount(0);
    expect(writes).toEqual([before,now]);
  } finally { await context.unrouteAll({behavior:"wait"}); await job.stop(); await rm(scratch,{recursive:true,force:true}); }
});
