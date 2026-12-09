import path from "node:path";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { app } from "../../apps/api/index";
import { openD1Database } from "../../apps/desktop/d1-adapter.mjs";
import { messages } from "../../apps/web/src/i18n";

const catalogue = JSON.parse(readFileSync(path.resolve("apps/web/src/locales.json"),"utf8")) as Record<string,{de:string;vi:string}>;
test.use({serviceWorkers:"block"});
for (const language of ["en","de","vi"] as const) test(`first-run account works without AI; an unavailable inventory has no stale setup actions (${language})`, async ({page,context}) => {
  const t = (s:string) => language === "en" ? s : catalogue[s][language];
  const origin = "http://127.0.0.1:39114", dist = path.resolve("dist");
  const db = openD1Database(":memory:",{migrationsDir:path.resolve("migrations")});
  const env = {DB:db as unknown as D1Database, APP_ORIGIN:origin,
    SESSION_SECRET:randomBytes(32).toString("hex"), FEED_SECRET:randomBytes(32).toString("hex"),
    ASSETS:{fetch:() => {throw Error("Unneeded");}} as unknown as Fetcher};
  const forbidden:string[] = [];
  let reads = 0;
  try {
    await context.exposeFunction("fixtureInventory",() => {
      reads++;
      if (reads !== 2) throw Error("Synthetic status unavailable");
      return {localRuntimeReady:false,runtimeState:"not-installed",memoryGiB:4,freeDiskGiB:3,models:[]};
    });
    await context.exposeFunction("forbidOptionalAction",(name:string) => {forbidden.push(name);throw Error("No provider");});
    await context.addInitScript(language => {
      const f = window as unknown as {fixtureInventory:()=>Promise<unknown>;forbidOptionalAction:(s:string)=>Promise<never>};
      Object.defineProperty(window,"uniLensDesktop",{value:{
        profile:async () => ({firstRun:true,language,localModel:null,storageGiB:1}), diagnostics:async () => null,
        modelStatus:() => f.fixtureInventory(), modelTransfer:async () => null,
        cloudStatus:async () => ({available:false,stored:false,connected:false,model:""}),
        ...Object.fromEntries(["startLocalRuntime","openOllamaSetup","downloadModel","testModel","selectModel","saveCloudKey"].map(
          key => [key,()=>f.forbidOptionalAction(key)])),
      }});
    },language);
    await context.route("**/*",async route => {
      const req = route.request(), u = new URL(req.url());
      if (u.origin !== origin) { forbidden.push("external request"); return route.abort(); }
      if (u.pathname === "/") return route.fulfill({path:path.join(dist,"index.html"),contentType:"text/html"});
      if (/^\/assets\/[\w.-]+\.(?:js|css)$/.test(u.pathname)) return route.fulfill({path:path.join(dist,u.pathname.slice(1)),
        contentType:u.pathname.endsWith(".js")?"text/javascript":"text/css"});
      if (u.pathname.startsWith("/api/")) {
        if (/^\/api\/(?:assistant|ai)\//.test(u.pathname) && req.method()!=="GET") {forbidden.push("provider request");return route.abort();}
        const res = await app.request(req.url(),{method:req.method(),headers:await req.allHeaders(),body:req.postData() ?? undefined},env);
        return route.fulfill({status:res.status,headers:Object.fromEntries(res.headers),body:await res.text()});
      }
      return route.fulfill({status:404});
    });
    await page.goto(origin);
    const setup = page.getByRole("region",{name:t("Set up UniLens")});
    await expect(setup.getByText(t("Create a local account to work offline. You can set up AI later."))).toBeVisible();
    await setup.getByRole("button",{name:t("Create local account")}).click();
    const form = page.getByRole("dialog");
    await form.getByLabel(t("Email"),{exact:true}).fill("offline@example.test");
    await form.getByLabel(t("Password · at least 12 characters")).fill("synthetic-local-password");
    await form.getByRole("button",{name:t("Create account"),exact:true}).click();
    await expect(page.getByText(t("PERSONAL WORKSPACE"),{exact:true})).toBeVisible();
    expect(reads).toBe(0);
    const nav = page.getByRole("navigation");
    await nav.getByRole("button",{name:messages[language].settings,exact:true}).click();
    const section = page.getByRole("region",{name:t("Local AI"),exact:true});
    const check = section.getByRole("button",{name:t("Check installed models")});
    const externalSetup = section.getByRole("button",{name:t("Open official Ollama setup")});
    await expect(section.getByText(t("Local model status is unavailable."))).toBeVisible();
    await check.focus(); await page.keyboard.press("Enter");
    await expect(section.getByText(t("Ollama is not installed. It is optional; your offline workspace works without it."))).toBeVisible();
    await expect(externalSetup).toBeVisible();
    await expect(check).toBeFocused(); await page.keyboard.press("Space");
    await expect(section.getByText(t("Local model status is unavailable."))).toBeVisible();
    await expect(externalSetup).toHaveCount(0); await expect(check).toBeFocused();
    await expect(section.getByText(t("Local AI is off. Your workspace works offline without it."))).toBeVisible();
    await nav.getByRole("button",{name:messages[language].courses,exact:true}).click();
    await expect(page.getByRole("heading",{name:messages[language].courses,exact:true})).toBeVisible();
    expect(await db.prepare("SELECT COUNT(*) AS n FROM users WHERE email='offline@example.test'").first("n")).toBe(1);
    expect(reads).toBe(3); expect(forbidden).toEqual([]);
  } finally { await context.unrouteAll({behavior:"wait"}); db.close(); }
});
