import path from "node:path";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { defaultPreferences } from "../../packages/core";
import { messages } from "../../apps/web/src/i18n";
import { readFileSync } from "node:fs";
const catalogue = JSON.parse(readFileSync(path.resolve("apps/web/src/locales.json"),"utf8")) as Record<string,{de:string;vi:string}>;

test.use({ serviceWorkers:"block" });
async function reach(page:Page, target:Locator) {
  for (let i=0; i<100; i++) {
    if (await target.evaluate(el => document.activeElement === el)) return;
    await page.keyboard.press("Tab");
  }
  await expect(target).toBeFocused();
}
for (const language of ["en","de","vi"] as const) test(`desktop diagnostics reports unavailable readings and keeps keyboard retry focus (${language})`, async ({page, context}) => {
  const t = (s:string) => language === "en" ? s : catalogue[s][language];
  const origin = "http://127.0.0.1:39113", dist = path.resolve("dist");
  await context.addInitScript(language => {
    Object.defineProperty(window,"uniLensDesktop",{value:{
      profile:async () => ({firstRun:false,language,localModel:null,storageGiB:1}),
      diagnostics:() => (window as unknown as { fixtureDiagnostics:()=>Promise<unknown> }).fixtureDiagnostics(),
      modelStatus:async () => { throw Error("no model"); }, modelTransfer:async () => null,
      cloudStatus:async () => ({available:false,stored:false,connected:false,model:""}),
    }});
  },language);
  let reads = 0, release!:()=>void;
  const held = new Promise<void>(r => {release = r;});
  await context.exposeFunction("fixtureDiagnostics",async () => {
    reads++;
    if (reads === 1) return null;
    if (reads === 3) { await held; throw Error("synthetic refusal"); }
    return {appVersion: reads===2 ? "0.2.0" : "0.2.1",
      ...(reads === 4 ? {buildIdentity:{schemaVersion:1,repository:"peteVo/unilens",version:"0.2.1",commit:"ab".repeat(20),runId:"12345",attempt:2}} : {}),
      platform:"linux",packaged:true,sandboxEnabled:true,
      trayAvailable:true,keyringAvailable:false,storageGiB:1,managedBytes:0,databaseBytes:2000,freeDiskGiB:1,memoryGiB:4,ollamaState:"not-installed"};
  });
  await context.route("**/*", async route => {
    const u = new URL(route.request().url());
    if (u.origin !== origin) return route.abort();
    if (u.pathname === "/") return route.fulfill({path:path.join(dist,"index.html"),contentType:"text/html"});
    if (/^\/assets\/[\w.-]+\.(?:js|css)$/.test(u.pathname)) return route.fulfill({path:path.join(dist,u.pathname.slice(1)),
      contentType:u.pathname.endsWith(".js")?"text/javascript":"text/css"});
    const fixtures:Record<string,unknown> = {
      "/api/me":{email:"diagnostics@example.test"}, "/api/data":{courses:[],items:[],changes:[],sources:[],preferences:{...defaultPreferences,language}},
      "/api/devices/profile":{enabled:false}, "/api/devices":{devices:[]}, "/api/materials/candidates":[],
    };
    return u.pathname in fixtures ? route.fulfill({json:fixtures[u.pathname]}) : route.fulfill({status:404});
  });
  await page.goto(origin);
  const settings = page.getByRole("navigation").getByRole("button",{name:messages[language].settings,exact:true});
  await expect(settings).toBeVisible(); await reach(page,settings); await page.keyboard.press("Enter");
  const section = page.getByRole("region",{name:t("Desktop diagnostics"),exact:true});
  const status = section.getByRole("status"), retry = section.getByRole("button",{name:t("Refresh diagnostics")});
  await expect(status).toHaveText(t("Diagnostics unavailable."));
  await reach(page,retry); await page.keyboard.press("Enter");
  await expect(section.getByRole("list")).toContainText("0.2.0");
  await expect(section.getByText(t("Build metadata: not recorded."))).toBeVisible();
  await expect(retry).toBeFocused(); await page.keyboard.press("Enter");
  try {
    await expect(status).toHaveText(t("Checking diagnostics…"));
    await expect(retry).toBeDisabled(); await expect(retry).toBeFocused();
    await expect(section.getByRole("list")).toHaveCount(0);
    await page.keyboard.press("Enter"); await page.keyboard.press("Space"); // The focused busy control cannot start extra reads.
  } finally { release(); }
  await expect(status).toHaveText(t("Diagnostics unavailable.")); await expect(retry).toBeFocused();
  await page.keyboard.press("Space");
  await expect(section.getByRole("list")).toContainText("0.2.1");
  await expect(retry).toBeFocused();
  await expect(status).toHaveText(t("Diagnostics ready."));
  const recorded = t("Recorded build: commit {0}, run {1}, attempt {2}. This does not verify the publisher.")
    .replace("{0}","ab".repeat(20)).replace("{1}","12345").replace("{2}","2");
  await expect(section.getByText(recorded,{exact:true})).toBeVisible();
  expect(reads).toBe(4);
});
