import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";

const catalogue = JSON.parse(readFileSync(path.resolve("apps/web/src/locales.json"),"utf8")) as Record<string,{de:string;vi:string}>;
test.use({serviceWorkers:"block"});
for (const language of ["en","de","vi"] as const) test(`unverified first-run import stays retryable and never restarts automatically (${language})`,async({page,context})=>{
  const origin="http://127.0.0.1:39117", dist=path.resolve("dist");
  const t = (s:string)=>language === "en" ? s : catalogue[s][language];
  let imports=0,restarts=0,release!:()=>void;
  const held = new Promise<void>(r=>{release=r;}), unexpected:string[]=[];
  await context.exposeFunction("syntheticImport",async()=>{
    imports++;
    if (imports===1) {await held; return {result:"ready"};} // unrecognized object, never proof of a verified import
    if (imports===2) throw Error("Synthetic bridge unavailable");
    return ["cancelled","busy","ready"][imports-3];
  });
  await context.exposeFunction("syntheticRestart",()=>{restarts++;return false;});
  await context.addInitScript(language=>{
    const fixture=window as unknown as {syntheticImport:()=>Promise<unknown>;syntheticRestart:()=>Promise<boolean>};
    Object.defineProperty(window,"uniLensDesktop",{value:{
      profile:async()=>({firstRun:true,language,localModel:null,storageGiB:1}),
      importBackup:()=>fixture.syntheticImport(),restartAfterImport:()=>fixture.syntheticRestart(),
    }});
  },language);
  await context.route("**/*",async route=>{
    const req=route.request(),u=new URL(req.url());
    if (u.origin!==origin || req.method()!=="GET") {unexpected.push("unexpected request");return route.abort();}
    if (u.pathname==="/") return route.fulfill({path:path.join(dist,"index.html"),contentType:"text/html"});
    if (/^\/assets\/[\w.-]+\.(?:js|css)$/.test(u.pathname)) return route.fulfill({path:path.join(dist,u.pathname.slice(1)),
      contentType:u.pathname.endsWith(".js")?"text/javascript":"text/css"});
    if (u.pathname==="/api/me") return route.fulfill({status:401,json:{error:"Sign in"}});
    return route.fulfill({status:404});
  });
  await page.goto(origin);
  const setup=page.getByRole("region",{name:t("Set up UniLens")}), choose=setup.getByRole("button",{name:t("Choose backup folder")});
  const restart=setup.getByRole("button",{name:t("Restart UniLens")}), create=setup.getByRole("button",{name:t("Create local account")});
  await expect(choose).toBeVisible();
  await expect(choose).toHaveAccessibleDescription([t("Choose the folder containing manifest.json, not the daily or manual folder above it. UniLens shows a summary before you confirm the import."), t("Backups include all local accounts and their records."), t("Import copies a verified full backup into this app and keeps the original backup.")].join(" "));
  expect(imports).toBe(0); expect(restarts).toBe(0);
  await choose.focus(); await page.keyboard.press("Enter");
  try {
    await expect(setup.getByRole("status")).toHaveText(t("Checking your backup selection…"));
    await expect(create).toBeDisabled();
    await page.keyboard.press("Space");
  } finally {release();}
  await expect(setup.getByRole("alert")).toHaveText(t("This backup could not be verified and opened."));
  await expect(choose).toBeFocused(); await expect(restart).toHaveCount(0); await expect(create).toBeEnabled();
  expect(imports).toBe(1); expect(restarts).toBe(0);
  await page.keyboard.press("Enter");
  await expect.poll(()=>imports).toBe(2); await expect(choose).toBeEnabled();
  await expect(setup.getByRole("alert")).toHaveText(t("This backup could not be verified and opened."));
  await page.keyboard.press("Space"); await expect.poll(()=>imports).toBe(3);
  // The host callback count advances before the renderer receives cancellation.
  // Wait for the import to settle, not just for the alert to clear at start.
  await expect(choose).toBeEnabled();
  await expect(setup.getByRole("alert")).toHaveCount(0); await expect(choose).toBeFocused();
  await page.keyboard.press("Enter"); await expect(setup.getByRole("alert")).toHaveText(t("Another backup import is in progress. Try again when it finishes."));
  await page.keyboard.press("Enter"); await expect(restart).toBeFocused();
  await expect(setup.getByRole("status")).toHaveText(t("Backup verified. Restart UniLens to open your imported workspace."));
  expect(imports).toBe(5); expect(restarts).toBe(0);
  await page.keyboard.press("Enter"); await expect(setup.getByRole("alert")).toHaveText(t("UniLens could not restart. Close and reopen the app."));
  expect(restarts).toBe(1); expect(unexpected).toEqual([]);
});
