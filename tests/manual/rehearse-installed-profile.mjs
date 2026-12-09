// Disposable Windows x64 / Debian x64 guest only; verify both packages separately.
// node tests/manual/rehearse-installed-profile.mjs --disposable-guest seed-a ABSOLUTE_INSTALLED_EXE
// After the operator's separate upgrade, use the same OS account and temporary directory:
// node tests/manual/rehearse-installed-profile.mjs --disposable-guest verify-b ABSOLUTE_INSTALLED_EXE RUN_ID
// Never supply a profile path. Discard the guest afterwards; no recursive cleanup or installer runs here.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { lstat, mkdir, open, readdir, realpath, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const format = "unilens-installed-profile-rehearsal-v1";
let stage = "consent and input checks";

async function directoryId(dir) {
  const stat = await lstat(dir, { bigint: true });
  assert(stat.isDirectory() && stat.ino !== 0n && path.relative(dir, await realpath(dir)) === "");
  if (process.getuid) assert(stat.uid === BigInt(process.getuid()) && (stat.mode & 0o077n) === 0n);
  return [String(stat.dev), String(stat.ino)];
}

// Refuse unexpected links, special files or an unexpectedly large fixture rather than
// opening their targets in B. Operate in a private guest, not a shared writable staging area.
async function checkTree(profile) {
  let count = 0;
  async function visit(dir, depth) {
    assert(depth < 24);
    for (const name of await readdir(dir)) {
      assert(++count <= 12000);
      const child = path.join(dir, name);
      const s = await lstat(child);
      if (s.isDirectory()) { assert(path.relative(child, await realpath(child)) === ""); await visit(child, depth + 1); }
      else assert(s.isFile() && s.nlink === 1);
    }
  }
  await visit(profile, 0);
}

async function readLedger(file) {
  const stat = await lstat(file);
  assert(stat.isFile() && stat.nlink === 1 && stat.size > 0 && stat.size <= 1024);
  const handle = await open(file, "r");
  try {
    const buffer = Buffer.alloc(1025);
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
    assert.equal(bytesRead, stat.size);
    return JSON.parse(buffer.subarray(0, bytesRead).toString("utf8"));
  } finally { await handle.close(); }
}

async function run(args) {
  const [consent, phase, exe, priorId] = args;
  const seed = phase === "seed-a";
  assert(consent === "--disposable-guest" && (seed ? args.length === 3 : phase === "verify-b" && args.length === 4 && uuid.test(priorId)));
  assert(["linux", "win32"].includes(process.platform) && process.arch === "x64");
  assert(!process.getuid || process.getuid() !== 0);
  assert(!process.env.DEBUG && !process.env.PWDEBUG && !process.env.NODE_OPTIONS &&
    !Object.keys(process.env).some(k => k.startsWith("ELECTRON_")));
  const expectedName = process.platform === "win32" ? "UniLens.exe" : "unilens";
  assert(path.isAbsolute(exe) && !/^(?:\\\\|\/\/)/.test(exe) && path.basename(exe) === expectedName);
  assert((await lstat(exe)).isFile() && path.relative(exe, await realpath(exe)) === "");
  const runId = seed ? randomUUID() : priorId;
  const root = path.join(await realpath(os.tmpdir()), "unilens-installer-rehearsal-" + runId);
  const profile = path.join(root, "profile"), ledger = path.join(root, "seed-evidence.json");
  if (seed) {
    // Non-recursive creation is exclusive: never adopt a pre-existing directory.
    await mkdir(root, { mode: 0o700 });
    await mkdir(profile, { mode: 0o700 });
  }
  stage = "owned fixture and seed-evidence checks";
  const ownership = { format, runId, root: await directoryId(root), profile: await directoryId(profile) };
  let before;
  if (!seed) {
    before = await readLedger(ledger);
    assert.deepEqual(before.ownership, ownership);
    assert(before.version === "0.2.0" && uuid.test(before.courseId));
    await checkTree(profile);
    // Single attempt. A failed/interrupted B run is not silently retried on mutated data.
    await writeFile(path.join(root, "verify-started"), format, { flag: "wx", mode: 0o600 });
  }

  const { _electron: electron, expect } = await import("@playwright/test");
  const email = `fixture-${runId}@example.test`, course = `Installer rehearsal ${runId}`;
  const version = seed ? "0.2.0" : "0.2.1";
  stage = "installed app startup and isolation checks";
  const app = await electron.launch({ executablePath: exe, args: [`--user-data-dir=${profile}`], chromiumSandbox: true, timeout: 20000 });
  let courseId;
  try {
    const info = await app.evaluate(({ app }) => ({
      name: app.getName(), version: app.getVersion(), packaged: app.isPackaged,
      profile: app.getPath("userData"), noSandbox: app.commandLine.hasSwitch("no-sandbox"),
    }));
    assert.equal(info.name, "UniLens");
    assert.equal(info.packaged, true);
    assert.equal(info.version, version);
    assert.equal(info.noSandbox, false);
    assert.equal(path.relative(profile, info.profile), "");
    const page = await app.firstWindow({ timeout: 20000 });
    await page.waitForURL(url => /^http:\/\/127\.0\.0\.1:[1-9]\d*$/.test(url.origin), { timeout: 10000 });
    const win = await app.browserWindow(page);
    const prefs = await win.evaluate(w => {
      const { sandbox, contextIsolation, nodeIntegration } = w.webContents.getLastWebPreferences();
      return { sandbox, contextIsolation, nodeIntegration };
    });
    assert.deepEqual(prefs, { sandbox: true, contextIsolation: true, nodeIntegration: false });
    page.setDefaultTimeout(10000);
    async function credentials() {
      await page.getByLabel("Email", { exact: true }).fill(email);
      await page.getByLabel("Password · at least 12 characters").fill("disposable-rehearsal-fixture-only");
    }
    stage = "synthetic account and visible course checks";
    const personal = page.getByText("PERSONAL WORKSPACE", { exact: true });
    if (seed) {
      await page.locator("section[aria-labelledby=desktop-setup-title]").getByRole("combobox").selectOption("en");
      await page.getByRole("button", { name: "Create local account", exact: true }).click();
      await credentials();
      await page.getByRole("button", { name: "Create account", exact: true }).click();
    } else {
      const login = page.locator(".demo-strip").getByRole("button", { name: "Sign in", exact: true });
      // Read the app's own current session after startup; never register a replacement account.
      await expect(page.getByRole("button", { name: "Open navigation" }).or(page.getByRole("navigation")).first()).toBeAttached();
      const session = await page.evaluate(async () => (await fetch("/api/me")).status);
      if (session === 401) {
        await login.click();
        await credentials();
        await page.getByRole("dialog").getByRole("button", { name: "Sign in", exact: true }).click();
      } else assert.equal(session, 200);
    }
    await expect(personal).toBeVisible();
    const toggle = page.getByRole("button", { name: "Open navigation" });
    if (await toggle.isVisible() && await toggle.getAttribute("aria-expanded") === "false") await toggle.click();
    await page.getByRole("navigation").getByRole("button", { name: "My courses", exact: true }).click();
    if (seed) {
      await page.getByRole("button", { name: "Add course", exact: true }).click();
      const dialog = page.getByRole("dialog");
      await dialog.getByLabel("Course name", { exact: true }).fill(course);
      await dialog.getByRole("button", { name: "Save", exact: true }).click();
    }
    await expect(page.getByRole("heading", { name: course, exact: true })).toBeVisible();
    const data = await page.evaluate(async () => {
      const [me, snapshot] = await Promise.all([fetch("/api/me"), fetch("/api/data")]);
      if (!me.ok || !snapshot.ok) throw Error("Local identity unavailable");
      return { email: (await me.json()).email, courses: (await snapshot.json()).courses.map(c => ({ id: c.id, name: c.name })) };
    });
    assert.equal(data.email, email);
    assert.equal(data.courses.length, 1);
    assert.equal(data.courses[0].name, course);
    courseId = data.courses[0].id;
    assert(uuid.test(courseId));
    if (!seed) assert.equal(courseId, before.courseId);
  } finally { await app.close(); }
  stage = "persisting synthetic seed evidence";
  if (seed) await writeFile(ledger, JSON.stringify({ ownership, version, courseId }), { flag: "wx", mode: 0o600 });
  return { phase, version, runId, courseId, result: seed ? "synthetic-profile-seeded" : "same-synthetic-course-visible",
    scope: "Packaged app/profile observation only; OS package inventory, backup recovery and rollback not verified." };
}

try { console.log(JSON.stringify(await run(process.argv.slice(2)))); }
catch { console.error("Installed-profile rehearsal did not pass: " + stage + ". No profile cleanup was performed."); process.exitCode = 1; }
