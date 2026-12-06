import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { _electron as electron, expect } from "@playwright/test";

const executable = process.argv[2];
if (!executable) throw new Error("Supply the path to the packaged UniLens executable.");
const profile = await mkdtemp(path.join(os.tmpdir(), "unilens-desktop-smoke-"));
const fixture = fileURLToPath(new URL("../../tests/fixtures/blank-page.pdf", import.meta.url));
const email = "desktop-smoke@example.test";
const password = "desktop-smoke-synthetic-pass";
const started = performance.now();
const launch = () => electron.launch({
  executablePath: path.resolve(executable),
  args: [`--user-data-dir=${profile}`],
  chromiumSandbox: true,
  timeout: 20_000,
});
async function openLibrary(page) {
  const toggle = page.getByRole("button", { name: "Open navigation" });
  if (await toggle.isVisible()) await toggle.click();
  await page.getByRole("navigation").getByRole("button", { name: "Library" }).click();
}
let app;
try {
  app = await launch();
  const page = await app.firstWindow();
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

  await page.locator(".demo-strip").getByRole("button", { name: "Sign in" }).click();
  await page.getByRole("button", { name: "Create an account", exact: true }).click();
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password · at least 12 characters").fill(password);
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await expect(page.getByText("PERSONAL WORKSPACE", { exact: true })).toBeVisible();
  const courseResponse = await page.evaluate(async () => {
    const response = await fetch("/api/courses", { method: "POST",
      headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: "Desktop PDF fixture" }) });
    return response.status;
  });
  assert.equal(courseResponse, 201);
  await page.reload();
  await openLibrary(page);
  await page.getByText("Import PDF", { exact: true }).click();
  await page.getByLabel("PDF file · up to 10 MB and 200 pages").setInputFiles(fixture);
  const beforePdf = performance.now();
  await page.getByRole("button", { name: "Save PDF", exact: true }).click();
  await expect(page.getByRole("figure", { name: "Original page 1" })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("PDF text indexing finished.", { exact: true })).toBeVisible();
  const pdfMs = Math.round(performance.now() - beforePdf);
  await app.close();
  app = await launch();
  const reopened = await app.firstWindow();
  await expect(reopened.getByText("PERSONAL WORKSPACE", { exact: true })).toBeVisible();
  await expect.poll(() => reopened.evaluate(async () => {
    const response = await fetch("/local-status", { cache: "no-store" });
    return response.json();
  })).toMatchObject({ desktop: true, backup_failed: false, last_backup: expect.any(String) });
  await openLibrary(reopened);
  await reopened.getByRole("button", { name: /blank-page\.pdf/ }).click();
  await expect(reopened.getByRole("figure", { name: "Original page 1" })).toBeVisible({ timeout: 20_000 });
  console.log(JSON.stringify({ platform: process.platform, startupMs, pdfMs, ...bundledRuntime }));
} finally {
  await app?.close();
  await rm(profile, { recursive: true, force: true, maxRetries: 5 });
}
