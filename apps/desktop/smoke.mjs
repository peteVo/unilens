import assert from "node:assert/strict";
import { copyFile, lstat, mkdir, mkdtemp, readFile, rm, statfs } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { _electron as electron, expect } from "@playwright/test";
import { manualBackupObservation, verifiedBackupLocation } from "./smoke-backup-selection.mjs";

const executable = process.argv[2];
const observeLocal = process.argv[3] === "--observe-calendar-and-pdf";
if (process.argv.length > (observeLocal ? 4 : 3)) throw new Error("Unrecognized package smoke option.");
if (!executable) throw new Error("Supply the path to the packaged UniLens executable.");
const profile = await mkdtemp(path.join(os.tmpdir(), "unilens-desktop-smoke-"));
const importedProfile = path.join(profile, "import-test-profile");
const fixture = fileURLToPath(new URL("../../tests/fixtures/blank-page.pdf", import.meta.url));
const email = "desktop-smoke@example.test";
const password = "desktop-smoke-synthetic-pass";
const started = performance.now();
const launch = (userData = profile) => electron.launch({
  executablePath: path.resolve(executable),
  args: [`--user-data-dir=${userData}`],
  chromiumSandbox: true,
  timeout: 20_000,
});
async function navigate(page, label) {
  const toggle = page.getByRole("button", { name: "Open navigation" });
  if (await toggle.isVisible() && await toggle.getAttribute("aria-expanded") === "false") await toggle.click();
  await page.getByRole("navigation").getByRole("button", { name: label, exact: true }).click();
}
function setupLanguage(page) {
  return page.locator("section[aria-labelledby=desktop-setup-title]").getByRole("combobox");
}
async function enterCredentials(page) {
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password · at least 12 characters").fill(password);
}
let app, profileConfirmed=!observeLocal;
try {
  app = await launch();
  if (observeLocal) {
    await (await import("./smoke-local-actions.mjs")).confirmSmokeProfile(app, profile, executable);
    profileConfirmed=true;
  }
  const page = await app.firstWindow();
  await setupLanguage(page).selectOption("en");
  await expect(page.getByRole("heading", { name: "Today", exact: true })).toBeVisible();
  const startupMs = Math.round(performance.now() - started);
  const bundledRuntime = await app.evaluate(({ app }) => ({
    electron: process.versions.electron,
    node: process.versions.node,
    workingSetKiB: app.getAppMetrics().reduce((sum, process) => sum + process.memory.workingSetSize, 0),
    sandboxDisabled: app.commandLine.hasSwitch("no-sandbox"),
  }));
  assert.equal(bundledRuntime.sandboxDisabled, false);
  const window = await app.browserWindow(page);
  const renderer = await window.evaluate((window) => {
    const preferences = window.webContents.getLastWebPreferences();
    return { sandbox: preferences.sandbox, contextIsolation: preferences.contextIsolation, nodeIntegration: preferences.nodeIntegration };
  });
  assert.deepEqual(renderer, { sandbox: true, contextIsolation: true, nodeIntegration: false });
  assert.equal(await page.evaluate(() => typeof window.require), "undefined");
  assert.equal(await page.evaluate(() => window.uniLensDesktop.version), 1);
  assert.equal(await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length), 0);
  assert.equal(await page.evaluate(() => Notification.requestPermission()), "granted");
  const origin = new URL(page.url()).origin;
  assert.match(origin, /^http:\/\/127\.0\.0\.1:[1-9]\d*$/);
  assert.equal((await fetch(`${origin}/api/auth/options`, { signal: AbortSignal.timeout(3000) })).status, 403);

  await setupLanguage(page).selectOption("de");
  await expect(page.getByRole("heading", { name: "UniLens einrichten", exact: true })).toBeVisible();
  await setupLanguage(page).selectOption("en");
  await page.getByRole("button", { name: "Create local account", exact: true }).click();
  await enterCredentials(page);
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await expect(page.getByText("PERSONAL WORKSPACE", { exact: true })).toBeVisible();
  const courseResponse = await page.evaluate(async () => {
    const response = await fetch("/api/courses", { method: "POST",
      headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: "Desktop PDF fixture" }) });
    return response.status;
  });
  assert.equal(courseResponse, 201);
  await page.reload();
  await navigate(page, "Library");
  await page.getByText("Import PDF", { exact: true }).click();
  await page.getByLabel("PDF file · up to 10 MB and 200 pages").setInputFiles(fixture);
  const beforePdf = performance.now();
  await page.getByRole("button", { name: "Save PDF", exact: true }).click();
  await expect(page.getByRole("figure", { name: "Original page 1" })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("PDF text indexing finished.", { exact: true })).toBeVisible();
  const pdfMs = Math.round(performance.now() - beforePdf);

  if (observeLocal) {
    // Neither action needs an upstream. Deny native fetch during this bounded slice instead of silently
    // reaching a university, provider or local daemon. Renderer requests are separately origin-scoped.
    await app.evaluate(() => {
      const marker=Symbol.for("unilens.smoke.localActions");
      if (globalThis[marker]) throw Error("Smoke network guard already active");
      const original=globalThis.fetch, state={original,attempted:false};
      globalThis[marker]=state;
      globalThis.fetch=async()=>{state.attempted=true;throw Error("External reads unavailable in this smoke");};
    });
    try {
      await (await import("./smoke-local-actions.mjs")).observeLocalActions(page, origin, fixture);
    } finally {
      assert.equal(await app.evaluate(() => {
        const marker=Symbol.for("unilens.smoke.localActions"), state=globalThis[marker];
        globalThis.fetch=state.original;delete globalThis[marker];return state.attempted;
      }),false,"Unexpected native fetch in local smoke slice");
    }
  }

  const folder = path.join(profile, "synthetic-folder");
  const nested = path.join(folder, "Prüfung Việt Nam");
  await mkdir(nested, { recursive: true });
  await copyFile(fileURLToPath(new URL("../../tests/fixtures/exercise.pdf", import.meta.url)), path.join(nested, "Übung.pdf"));
  await page.getByText("Import PDF folder", { exact: true }).click();
  await page.getByLabel("Folder of PDFs").setInputFiles(folder);
  await page.getByRole("button", { name: "Copy PDFs to this module" }).click();
  await expect(page.getByText("1 PDFs available in this module. 0 remain in the batch.", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Index new PDF pages" }).click();
  await expect(page.getByText("Processed PDFs (1). Partial results (0). Failed (0).", { exact: true })).toBeVisible();
  // Exercise the packaged UI and its real local API before any model test substitutions.
  await navigate(page, "Sources");
  const university = page.getByRole("region", { name: "University connections", exact: true });
  await expect(university.getByText("University sync is disabled in this workspace.", { exact: false })).toBeVisible();
  await expect(university.getByLabel("Connection type", { exact: true })).toHaveCount(0);
  // Sources has two equivalent import actions. Open the dialog without selecting a file.
  await page.getByRole("main").getByRole("button", { name: "Import calendar", exact: true }).first().click();
  const calendarImport = page.getByRole("dialog", { name: "Import a calendar", exact: true });
  const calendarFile = calendarImport.getByLabel("Calendar file", { exact: true });
  await expect(calendarFile).toBeVisible();
  await expect(calendarFile).toBeEnabled();
  await calendarImport.getByRole("button", { name: "Close dialog", exact: true }).click();

  await navigate(page, "Settings");
  const paired = page.getByRole("region", { name: "Paired devices", exact: true });
  await expect(paired.getByText("Private device sync is off in this workspace.", { exact: false })).toBeVisible();
  await expect(paired.getByRole("button", { name: "Create pairing token", exact: true })).toHaveCount(0);
  await expect(paired.getByLabel("Pairing token", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Desktop diagnostics", exact: true })).toBeVisible();
  await expect(page.getByText(/Sandbox active/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "OpenAI course answers", exact: true })).toBeVisible();
  assert.deepEqual(await page.evaluate(async () => (await fetch("/api/assistant/external/status")).json()), { enabled: false });
  await page.getByRole("region", { name: "Desktop storage" }).getByRole("combobox").selectOption("1");
  await expect(page.getByText("Workspace storage limit saved.", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Back up now", exact: true }).click();
  await expect(page.getByText("Local backup verified.", { exact: true })).toBeVisible();
  const backupStatus = page => page.evaluate(async () =>
    (await fetch("/local-status",{cache:"no-store"})).json());
  const manualBackup = manualBackupObservation(await backupStatus(page));
  const modelManifest = await readFile(new URL("../../tests/fixtures/ollama-qwen2.5-1.5b-manifest.json", import.meta.url), "utf8");
  const disk = await statfs(profile);
  const exerciseDownload = disk.bavail * disk.bsize > 2.1e9 && os.totalmem() >= 4 * 1024 ** 3;
  await app.evaluate((_electron, { manifest, exerciseDownload }) => {
    const request = globalThis.fetch;
    let installed = !exerciseDownload;
    globalThis.fetch = (input, options) => {
      if (input === "http://127.0.0.1:11434/api/status") return Promise.resolve(Response.json({ cloud: { disabled: true } }));
      if (input === "https://registry.ollama.ai/v2/library/qwen2.5/manifests/1.5b")
        return Promise.resolve(new Response(manifest));
      if (input === "http://127.0.0.1:11434/api/pull") {
        return new Promise((resolve) => setTimeout(() => {
          installed = true;
          resolve(new Response('{"status":"success"}\n'));
        }, 200));
      }
      if (input === "http://127.0.0.1:11434/api/chat") {
        return Promise.resolve(Response.json({ message: { content: "OK" } }));
      }
      if (input === "http://127.0.0.1:11434/api/tags") return Promise.resolve(Response.json({ models: installed ? [{
        name: "qwen2.5:1.5b", size: 986061892,
        digest: "65ec06548149b04c096a120e4a6da9d4017ea809c91734ea5631e89f96ddc57b",
      }] : [] }));
      return request(input, options);
    };
  }, { manifest: modelManifest, exerciseDownload });
  await page.getByRole("button", { name: "Check installed models", exact: true }).click();
  if (os.totalmem() >= 4 * 1024 ** 3) {
    if (exerciseDownload) {
      await page.getByRole("button", { name: "Download qwen2.5:1.5b", exact: true }).click();
      await expect(page.getByText("Model download verified.", { exact: true })).toBeVisible();
    }
    await page.getByRole("button", { name: "Use qwen2.5:1.5b", exact: true }).click();
    await expect(page.getByText("Local AI enabled.", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Test local AI", exact: true }).click();
    await expect(page.getByText(/Local AI verified in \d+ ms: OK/)).toBeVisible();
    const readiness = () => page.evaluate(async () => (await fetch("/api/assistant/status")).json());
    assert.deepEqual(await readiness(), { ready: true, model: "qwen2.5:1.5b" });
    await page.getByRole("button", { name: "Turn off local AI", exact: true }).click();
    await expect(page.getByText("Local AI disabled.", { exact: true })).toBeVisible();
    assert.deepEqual(await readiness(), { ready: false });
  } else {
    await expect(page.getByText("This computer has too little RAM for this model.").first()).toBeVisible();
  }
  await app.close();
  app = await launch();
  const reopened = await app.firstWindow();
  await expect(reopened.getByText("PERSONAL WORKSPACE", { exact: true })).toBeVisible();
  await expect.poll(() => reopened.evaluate(async () => {
    const response = await fetch("/local-status", { cache: "no-store" });
    return response.json();
  })).toMatchObject({ desktop: true, backup_failed: false, last_backup: expect.any(String) });
  await navigate(reopened, "Library");
  await reopened.getByRole("button", { name: /blank-page\.pdf/ }).click();
  await expect(reopened.getByRole("figure", { name: "Original page 1" })).toBeVisible({ timeout: 20_000 });
  assert.equal(await reopened.evaluate(async () => (await window.uniLensDesktop.profile()).storageGiB), 1);

  const {source:backupPath} = verifiedBackupLocation(profile,manualBackup);
  if (manualBackup.pool === "manual") {
    // Fresh smoke profile: a scheduled backup is due after first signup or the
    // next launch. It must not be postponed by the prior explicit manual save.
    await expect.poll(() => backupStatus(reopened),{timeout:20_000})
      .toMatchObject({last_daily_backup:expect.any(String)});
    const afterRestart = await backupStatus(reopened);
    assert.deepEqual(manualBackupObservation(afterRestart),manualBackup);
    const {source:dailyPath} = verifiedBackupLocation(profile,{pool:"daily",iso:afterRestart.last_daily_backup});
    assert.notEqual(dailyPath,backupPath);
    assert.ok((await lstat(dailyPath)).isDirectory() && (await lstat(backupPath)).isDirectory());
  }
  await app.close();
  app = await launch(importedProfile);
  await app.evaluate(({ dialog }, backup) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [backup] });
    dialog.showMessageBox = async () => ({ response: 1 });
  }, backupPath);
  const importer = await app.firstWindow();
  await setupLanguage(importer).selectOption("en");
  await importer.getByRole("button", { name: "Choose backup folder", exact: true }).click();
  await expect(importer.getByText("Backup verified. Restart UniLens to open your imported workspace.", { exact: true })).toBeVisible();
  await app.close();
  app = await launch(importedProfile);
  const imported = await app.firstWindow();
  await imported.locator(".demo-strip").getByRole("button", { name: "Sign in" }).click();
  await enterCredentials(imported);
  await imported.getByRole("dialog").getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(imported.getByText("PERSONAL WORKSPACE", { exact: true })).toBeVisible();
  await navigate(imported, "Library");
  await imported.getByRole("button", { name: /blank-page\.pdf/ }).click();
  await expect(imported.getByRole("figure", { name: "Original page 1" })).toBeVisible({ timeout: 20_000 });
  if (observeLocal) console.error(JSON.stringify({ observation: "unilens-local-file-actions-v1", locale: "de", calendarPreviewNoImport: true,
    explicitCalendarImport: true, selectedManagedPdfVerified: true }));
  console.log(JSON.stringify({ platform: process.platform, startupMs, pdfMs, defaultOffScreensVerified: true, mockDownload: exerciseDownload, ...bundledRuntime }));
} catch (error) {
  const [window] = app?.windows() ?? [];
  if (window && profileConfirmed) console.error(await window.evaluate(() => ({
    language: document.documentElement.lang,
    width: innerWidth,
    navigation: Array.from(document.querySelectorAll("nav button"), (button) => button.textContent),
    headings: Array.from(document.querySelectorAll("h1, h2"), (heading) => heading.textContent),
  })).catch(() => undefined));
  throw error;
} finally {
  await app?.close();
  await rm(profile, { recursive: true, force: true, maxRetries: 5 });
}
