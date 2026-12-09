// Separate opt-in diagnostic. Caller must independently verify the DEB and installation.
// No change to the ordinary candidate smoke, its provenance check or its output.
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import type { ElectronApplication, Page } from "@playwright/test";

type Host = { platform:string; arch:string; uid?:number; actions?:string; runner?:string };
export function eligibleHost(args:readonly string[], host:Host) {
  return args.length === 1 && args[0] === "--confirm-disposable-runner" && host.platform === "linux" && host.arch === "x64" &&
    Number.isSafeInteger(host.uid) && (host.uid ?? 0) > 0 && host.actions === "true" && host.runner === "github-hosted";
}

const phases = ["electronLaunch","firstWindow","selectSetupEnglish","todayHeadingVisible","demoWorkspaceVisible","firstRunButtonEnabled","firstRunActionReady"] as const;
type Phase = typeof phases[number];
// Quantize cumulative offsets before subtraction so integers sum exactly. These are host-observed
// Playwright await boundaries, not isolated Electron CPU or renderer-process timings.
export async function observeStartup(driver:Record<Phase, () => Promise<void>>, now = () => performance.now()) {
  const start = now();
  if (!Number.isFinite(start) || start < 0) throw Error("Invalid monotonic clock");
  let prior = start, elapsed = 0, throughTodayMs = 0;
  const phasesMs = {} as Record<Phase,number>;
  for (const name of phases) {
    await driver[name]();
    const at = now(), offset = Math.round(at - start);
    if (!Number.isFinite(at) || at < prior || !Number.isSafeInteger(offset)) throw Error("Invalid monotonic clock");
    phasesMs[name] = offset - elapsed;
    if (name === "todayHeadingVisible") throughTodayMs = offset;
    prior = at; elapsed = offset;
  }
  return { schemaVersion:2, measurement:"synthetic-fresh-profile-installed-deb-startup", sampleCount:1,
    phasesMs, throughTodayMs, totalMs:elapsed };
}

async function run() {
  if (!eligibleHost(process.argv.slice(2),{ platform:process.platform, arch:process.arch, uid:process.getuid?.(),
    actions:process.env.GITHUB_ACTIONS, runner:process.env.RUNNER_ENVIRONMENT })) throw Error("Host or consent unavailable");
  // Dependency loading and scratch allocation precede the timer, as in the full smoke.
  const lifetime = process.env.UNILENS_MEASURE_MAIN_LIFETIME === "1" ? await import("./linux-main-lifetime") : null;
  let clockBefore:string|undefined, clockAfter:string|undefined, launchNs = 0n;
  const { _electron, expect } = await import("@playwright/test");
  const profile = await mkdtemp(path.join(os.tmpdir(),"unilens-phase-synthetic-"));
  let app:ElectronApplication | undefined, page:Page;
  try {
    const result = await observeStartup({
      async electronLaunch() {
        if (lifetime) clockBefore = lifetime.readBootClock();
        const begin = lifetime ? process.hrtime.bigint() : 0n;
        app = await _electron.launch({executablePath:"/opt/UniLens/unilens", args:[`--user-data-dir=${profile}`], chromiumSandbox:true,timeout:20_000});
        if (lifetime) { launchNs = process.hrtime.bigint() - begin; clockAfter = lifetime.readBootClock(); }
      },
      async firstWindow() { page = await app!.firstWindow({timeout:20_000}); },
      async selectSetupEnglish() { await page.locator("section[aria-labelledby=desktop-setup-title]").getByRole("combobox").selectOption("en",{timeout:15_000}); },
      async todayHeadingVisible() { await expect(page.getByRole("heading",{name:"Today",exact:true})).toBeVisible({timeout:15_000}); },
      async demoWorkspaceVisible() {
        await expect(page.getByText("DEMO WORKSPACE",{exact:true})).toBeVisible({timeout:15_000});
      },
      async firstRunButtonEnabled() {
        const button=page.getByRole("button",{name:"Create local account",exact:true});
        await expect(button).toBeVisible({timeout:15_000});
        await expect(button).toBeEnabled({timeout:15_000});
      },
      async firstRunActionReady() {
        // The trial adds stability and hit-testing without clicking or creating an account.
        await page.getByRole("button",{name:"Create local account",exact:true}).click({trial:true,timeout:15_000});
      },
    });
    const owned = await app!.evaluate(({app},expected:string) =>
      app.getPath("userData") === expected && !app.commandLine.hasSwitch("no-sandbox"),profile);
    const window = await app!.browserWindow(page!);
    const restricted = await window.evaluate(w => {
      const p = w.webContents.getLastWebPreferences();
      return p?.sandbox === true && p.contextIsolation === true && p.nodeIntegration === false;
    });
    if (!owned || !restricted) throw Error("Unexpected diagnostic context");
    if (lifetime) {
      const child = app!.process();
      try {
        const main = await app!.evaluate(lifetime.readOwnBirth);
        if (child.exitCode !== null || child.signalCode !== null) return lifetime.unavailable();
        return lifetime.reportOwnedMain(clockBefore,clockAfter,launchNs,child.pid,main);
      } catch { return lifetime.unavailable(); }
    }
    return result;
  } finally {
    try { await app?.close(); } finally { await rm(profile,{recursive:true,force:true,maxRetries:5}); }
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try { console.log(JSON.stringify(await run())); }
  catch { console.error("No startup phase sample: disposable host, opt-in, installation and readiness checks are required."); process.exitCode = 1; }
}
