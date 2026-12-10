// Disposable Windows x64 / Debian x64 guest only; verify both packages separately.
// node tests/manual/rehearse-installed-profile.mjs --disposable-guest seed-a ABSOLUTE_INSTALLED_EXE
// After the operator's separate upgrade, use the same OS account and temporary directory:
// node tests/manual/rehearse-installed-profile.mjs --disposable-guest verify-b ABSOLUTE_INSTALLED_EXE RUN_ID
// Recovery variant: append --with-recovery to BOTH commands. Then, only after A is reinstalled:
// node tests/manual/rehearse-installed-profile.mjs --disposable-guest restore-a ABSOLUTE_INSTALLED_EXE RUN_ID
// Optional PDF variant: append --with-managed-pdf after the other flags in all three phases.
// Actual migration variant: append --with-migration-proof last; only for pinned A/B builds with known different schema.
// For the separate 0031 checkpoint use --with-term-migration-proof instead, never both.
// Never upload the synthetic profile, checkpoints or secrets. Only the small JSON results are evidence.
// Never supply a profile path. Discard the guest afterwards; no recursive cleanup or installer runs here.
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
import { lstat, mkdir, open, readdir, realpath, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { manualBackupObservation, verifiedBackupLocation } from "../../apps/desktop/smoke-backup-selection.mjs";

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const format = "unilens-installed-profile-rehearsal-v1";
const termFixture = "Synthetic spring term";
const termMigrationName = "0031_course_term_label.sql";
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
  assert(stat.isFile() && stat.nlink === 1 && stat.size > 0 && stat.size <= 2048);
  const handle = await open(file, "r");
  try {
    const buffer = Buffer.alloc(2049);
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
    assert.equal(bytesRead, stat.size);
    return JSON.parse(buffer.subarray(0, bytesRead).toString("utf8"));
  } finally { await handle.close(); }
}

// These tiny synthetic backups allow at most one independently pinned PDF. Keep the two full
// native backups outside the mutable profile, and never print file paths or secret hashes.
const limits = { "manifest.json": 65536, "secrets.json": 8192, "workspace.sqlite": 32 * 1024 * 1024 };
async function checkpointBytes(file, limit) {
  const stat = await lstat(file);
  assert(stat.isFile() && stat.nlink === 1 && stat.size > 0 && stat.size <= limit);
  const handle = await open(file, "r");
  try {
    const bytes = Buffer.alloc(stat.size + 1);
    let used = 0;
    while (used < bytes.length) {
      const n = (await handle.read(bytes, used, bytes.length - used, used)).bytesRead;
      if (!n) break;
      used += n;
    }
    assert.equal(used, stat.size);
    return bytes.subarray(0, used);
  } finally { await handle.close(); }
}

const pdfFixture = {
  source: fileURLToPath(new URL("../fixtures/blank-page.pdf", import.meta.url)),
  name: "blank-page.pdf", bytes: 815, pages: 2,
  sha256: "2e72a9c6650455d800510f540b32d428698724ee0d4346599d358be43a28e02a",
};

async function readOnlyManagedPdf(directory, pdf) {
  assert(pdf.sha256 === pdfFixture.sha256 && pdf.bytes === pdfFixture.bytes);
  const files = path.join(directory, "files");
  const shard = pdf.sha256.slice(0, 2), filename = pdf.sha256 + ".pdf";
  const location = path.join(files, shard);
  await directoryId(files); await directoryId(location);
  assert.deepEqual(await readdir(files), [shard]);
  assert.deepEqual(await readdir(location), [filename]);
  const data = await checkpointBytes(path.join(location, filename), pdf.bytes);
  assert.equal(data.length, pdf.bytes);
  assert.equal(createHash("sha256").update(data).digest("hex"), pdf.sha256);
  return data;
}

export async function inspectCheckpoint(directory, email, expectedCourses, pdf, migration = "not-checked") {
  await directoryId(directory);
  assert.deepEqual((await readdir(directory)).sort(), (pdf ? [...Object.keys(limits), "files"] : Object.keys(limits)).sort());
  const fingerprints = {};
  let manifest;
  for (const [name, limit] of Object.entries(limits)) {
    const bytes = await checkpointBytes(path.join(directory, name), limit);
    fingerprints[name] = createHash("sha256").update(bytes).digest("hex");
    if (name === "manifest.json") manifest = JSON.parse(bytes.toString("utf8"));
  }
  assert.equal(manifest.sha256, fingerprints["workspace.sqlite"]);
  if (pdf) {
    assert.deepEqual(manifest.managed_files, { [pdf.sha256]: pdf.bytes });
    await readOnlyManagedPdf(directory, pdf);
    fingerprints.fixturePdf = pdf.sha256;
  } else assert.equal(manifest.managed_files, undefined);
  // Inspect only the bounded retained backup, never the active A/B profile database.
  const { DatabaseSync } = await import("node:sqlite");
  const check = new DatabaseSync(":memory:");
  try {
    const uri = pathToFileURL(path.join(directory, "workspace.sqlite"));
    uri.search = "?mode=ro&immutable=1";
    check.prepare("ATTACH DATABASE ? AS held").run(uri.href);
    if (migration === "original-term-schema" || migration === "migrated-term-schema") {
      const newer = migration === "migrated-term-schema";
      const names = ["0029_desktop_reminder_receipts.sql", "0030_course_archive.sql", termMigrationName];
      const applied = check.prepare("SELECT name FROM held.d1_migrations WHERE name IN (?,?,?) ORDER BY name").all(...names);
      assert.deepEqual(applied.map(r => r.name), newer ? names : names.slice(0, 2));
      const columns = check.prepare("PRAGMA held.table_info(courses)").all();
      assert.equal(columns.some(r => r.name === "term_label"), newer);
      assert.equal(columns.some(r => r.name === "archived_at"), true);
      assert.equal(check.prepare("SELECT count(*) AS n FROM held.courses WHERE archived_at IS NOT NULL").get().n, 0);
      if (newer) {
        const labels = check.prepare("SELECT id,term_label FROM held.courses ORDER BY id LIMIT 3").all();
        assert.equal(expectedCourses.length, 2);
        assert.deepEqual(labels.map(r=>[r.id,r.term_label]), expectedCourses.map((r,i)=>[r.id,i===0 ? termFixture : null])
          .sort(([x],[y])=>x<y?-1:x>y?1:0));
      }
    } else if (migration !== "not-checked") {
      assert(migration === "original-schema" || migration === "migrated-schema");
      const newer = migration === "migrated-schema";
      const names = ["0029_desktop_reminder_receipts.sql", "0030_course_archive.sql"];
      const applied = check.prepare("SELECT name FROM held.d1_migrations WHERE name IN (?,?) ORDER BY name").all(...names);
      assert.deepEqual(applied.map(r => r.name), newer ? names : []);
      const archiveField = check.prepare("PRAGMA held.table_info(courses)").all().find(r => r.name === "archived_at");
      const receiptTable = check.prepare("SELECT name FROM held.sqlite_schema WHERE type='table' AND name='desktop_reminder_receipts'").get();
      assert.equal(Boolean(archiveField), newer);
      assert.equal(Boolean(receiptTable), newer);
      if (newer) {
        assert.equal(check.prepare("SELECT count(*) AS n FROM held.courses WHERE archived_at IS NOT NULL").get().n, 0);
        assert.equal(check.prepare("SELECT count(*) AS n FROM held.desktop_reminder_receipts").get().n, 0);
      }
    }
    const users = check.prepare("SELECT email FROM held.users LIMIT 2").all();
    assert.deepEqual(users.map(u => u.email), [email]);
    const courses = check.prepare("SELECT c.id,c.name,u.email FROM held.courses c LEFT JOIN held.users u ON u.id=c.user_id ORDER BY c.id LIMIT 3").all();
    assert.deepEqual(courses.map(c => [c.id, c.name, c.email]),
      expectedCourses.map(c => [c.id, c.name, email]).sort(([a],[b]) => a < b ? -1 : a > b ? 1 : 0));
    if (pdf) {
      const rows = check.prepare(`SELECT d.id,d.course_id,d.name,r.id AS revision_id,
        r.sha256,r.byte_length,r.page_count,r.user_id=d.user_id AS same_owner
        FROM held.library_documents d JOIN held.library_revisions r ON r.document_id=d.id
        WHERE r.state='ready' LIMIT 2`).all();
      assert.deepEqual(rows.map(row => ({...row})), [{
        id: pdf.documentId, course_id: pdf.courseId, name: pdfFixture.name, revision_id: pdf.revisionId,
        sha256: pdf.sha256, byte_length: pdf.bytes, page_count: pdfFixture.pages, same_owner: 1,
      }]);
    }
  } finally { check.close(); }
  return fingerprints;
}

export async function holdCheckpoint(profile, iso, destination, email, courses, pdf, migration, pool = "legacy") {
  const {root,parent,source} = verifiedBackupLocation(profile,{pool,iso});
  await directoryId(root);
  if (parent !== root) await directoryId(parent);
  await directoryId(source);
  await mkdir(destination, { mode: 0o700 });
  for (const [name, limit] of Object.entries(limits))
    await writeFile(path.join(destination, name), await checkpointBytes(path.join(source, name), limit), { flag: "wx", mode: 0o600 });
  if (pdf) {
    const data = await readOnlyManagedPdf(source, pdf);
    const files = path.join(destination, "files"), shard = path.join(files, pdf.sha256.slice(0, 2));
    await mkdir(files, { mode: 0o700 }); await mkdir(shard, { mode: 0o700 });
    await writeFile(path.join(shard, pdf.sha256 + ".pdf"), data, { flag: "wx", mode: 0o600 });
  }
  return inspectCheckpoint(destination, email, courses, pdf, migration);
}

async function run(args) {
  const termProof = args.at(-1) === "--with-term-migration-proof";
  const migrationProof = termProof || args.at(-1) === "--with-migration-proof";
  if (migrationProof) args = args.slice(0, -1);
  const managedPdf = args.at(-1) === "--with-managed-pdf";
  if (managedPdf) args = args.slice(0, -1);
  const recovery = args.at(-1) === "--with-recovery";
  if (recovery) args = args.slice(0, -1);
  const [consent, phase, exe, priorId] = args;
  const restore = phase === "restore-a";
  const seed = phase === "seed-a";
  assert(!(managedPdf || migrationProof) || recovery || restore);
  const schemaA = termProof ? "original-term-schema" : migrationProof ? "original-schema" : undefined;
  const schemaB = termProof ? "migrated-term-schema" : migrationProof ? "migrated-schema" : undefined;
  assert(consent === "--disposable-guest" && (seed ? args.length === 3 : (phase === "verify-b" || (restore && !recovery)) && args.length === 4 && uuid.test(priorId)));
  assert(["linux", "win32"].includes(process.platform) && process.arch === "x64");
  assert(!process.getuid || process.getuid() !== 0);
  assert(!process.env.DEBUG && !process.env.PWDEBUG && !process.env.NODE_OPTIONS &&
    !Object.keys(process.env).some(k => k.startsWith("ELECTRON_")));
  const expectedName = process.platform === "win32" ? "UniLens.exe" : "unilens";
  assert(path.isAbsolute(exe) && !/^(?:\\\\|\/\/)/.test(exe) && path.basename(exe) === expectedName);
  assert((await lstat(exe)).isFile() && path.relative(exe, await realpath(exe)) === "");
  const runId = seed ? randomUUID() : priorId;
  const selectedBase = process.env.UNILENS_REHEARSAL_SCRATCH;
  let base = await realpath(os.tmpdir());
  if (selectedBase !== undefined) {
    // The hosted Linux orchestrator keeps its private profile base separate from
    // Xvfb and Electron temporary files. This is a scratch parent, never a profile.
    assert(process.platform === "linux" && path.isAbsolute(selectedBase));
    await directoryId(selectedBase);
    assert(path.basename(selectedBase) === "profiles");
    assert(/^unilens-deb-rehearsal\.[a-zA-Z0-9]{8}$/.test(path.basename(path.dirname(selectedBase))));
    await directoryId(path.dirname(selectedBase));
    base = selectedBase;
  }
  const root = path.join(base, "unilens-installer-rehearsal-" + runId);
  const profile = path.join(root, "profile"), ledger = path.join(root, "seed-evidence.json");
  if (seed) {
    // Non-recursive creation is exclusive: never adopt a pre-existing directory.
    await mkdir(root, { mode: 0o700 });
    await mkdir(profile, { mode: 0o700 });
  }
  stage = "owned fixture and seed-evidence checks";
  const ownership = { format, runId, root: await directoryId(root), profile: await directoryId(profile) };
  const checkpointA = path.join(root, "checkpoint-a"), checkpointB = path.join(root, "checkpoint-b");
  const bLedger = path.join(root, "b-evidence.json");
  const email = `fixture-${runId}@example.test`, course = `Installer rehearsal ${runId}`, bCourse = `B-only rehearsal ${runId}`;
  let before, after;
  if (!seed) {
    before = await readLedger(ledger);
    assert.deepEqual(before.ownership, ownership);
    assert(before.version === "0.2.0" && uuid.test(before.courseId));
    if (restore || recovery) {
      assert.equal(Boolean(before.pdf), managedPdf);
      assert.equal(before.schema, schemaA);
      assert.deepEqual(await inspectCheckpoint(checkpointA, email, [{ id: before.courseId, name: course }], before.pdf, schemaA), before.backup);
    }
    if (restore) {
      after = await readLedger(bLedger);
      assert.deepEqual(after.ownership, ownership);
      assert.deepEqual(after.pdf, before.pdf);
      assert.equal(after.schema, schemaB);
      assert(after.version === "0.2.1" && after.courseId === before.courseId && uuid.test(after.bOnlyCourseId) && after.bOnlyCourseId !== before.courseId);
      assert.deepEqual(await inspectCheckpoint(checkpointB, email, [
        { id: before.courseId, name: course }, { id: after.bOnlyCourseId, name: bCourse },
      ], after.pdf, schemaB), after.backup);
    } else await checkTree(profile);
    // Single attempt. A failed/interrupted B run is not silently retried on mutated data.
    await writeFile(path.join(root, restore ? "restore-started" : "verify-started"), format, { flag: "wx", mode: 0o600 });
  }

  const { _electron: electron, expect } = await import("@playwright/test");
  const activeProfile = restore ? path.join(root, "fresh-recovered-a") : profile;
  if (restore) await mkdir(activeProfile, { mode: 0o700 }); // Refuse to reuse any previous recovery destination.
  const version = seed || restore ? "0.2.0" : "0.2.1";
  stage = "installed app startup and isolation checks";
  const launch = () => electron.launch({ executablePath: exe, args: [`--user-data-dir=${activeProfile}`], chromiumSandbox: true, timeout: 20000 });
  let app = await launch();
  async function checkedPage() {
    const info = await app.evaluate(({ app }) => ({
      name: app.getName(), version: app.getVersion(), packaged: app.isPackaged,
      profile: app.getPath("userData"), noSandbox: app.commandLine.hasSwitch("no-sandbox"),
    }));
    // Electron reads package.json's name when packaged metadata omits productName.
    // The pinned DEB's app.asar uses @unilens/desktop; the OS package retains UniLens branding.
    stage = "packaged identity and version checks";
    assert(["UniLens", "@unilens/desktop"].includes(info.name));
    assert.equal(info.packaged, true);
    assert.equal(info.version, version);
    assert.equal(info.noSandbox, false);
    assert.equal(path.relative(activeProfile, info.profile), "");
    stage = "first packaged window checks";
    const page = await app.firstWindow({ timeout: 20000 });
    await page.waitForURL(url => /^http:\/\/127\.0\.0\.1:[1-9]\d*$/.test(url.origin), { timeout: 10000 });
    const win = await app.browserWindow(page);
    stage = "renderer isolation checks";
    const prefs = await win.evaluate(w => {
      const { sandbox, contextIsolation, nodeIntegration } = w.webContents.getLastWebPreferences();
      return { sandbox, contextIsolation, nodeIntegration };
    });
    assert.deepEqual(prefs, { sandbox: true, contextIsolation: true, nodeIntegration: false });
    page.setDefaultTimeout(10000);
    return page;
  }
  let courseId, bOnlyCourseId, backupVisit, pdf;
  try {
    let page = await checkedPage();
    if (restore) {
      stage = "importing retained A recovery point into a fresh A profile";
      await app.evaluate(({ dialog }, selected) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [selected] }); dialog.showMessageBox = async () => ({ response: 1 }); }, checkpointA);
      await page.locator("section[aria-labelledby=desktop-setup-title]").getByRole("combobox").selectOption("en");
      await page.getByRole("button", { name: "Choose backup folder", exact: true }).click();
      await expect(page.getByText("Backup verified. Restart UniLens to open your imported workspace.", { exact: true })).toBeVisible({ timeout: 20000 });
      await app.close(); app = undefined;
      app = await launch(); page = await checkedPage();
    }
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
    async function navigate(label) {
      const toggle = page.getByRole("button", { name: "Open navigation" });
      if (await toggle.isVisible() && await toggle.getAttribute("aria-expanded") === "false") await toggle.click();
      await page.getByRole("navigation").getByRole("button", { name: label, exact: true }).click();
    }
    await navigate("My courses");
    async function addCourse(name) {
      await page.getByRole("button", { name: "Add course", exact: true }).click();
      const dialog = page.getByRole("dialog");
      await dialog.getByLabel("Course name", { exact: true }).fill(name);
      await dialog.getByRole("button", { name: "Save", exact: true }).click();
    }
    if (seed) await addCourse(course);
    await expect(page.getByRole("heading", { name: course, exact: true })).toBeVisible();
    const snapshot = () => page.evaluate(async () => {
      const [me, snapshot] = await Promise.all([fetch("/api/me"), fetch("/api/data")]);
      if (!me.ok || !snapshot.ok) throw Error("Local identity unavailable");
      return { email: (await me.json()).email, courses: (await snapshot.json()).courses.map(c => ({ id: c.id, name: c.name })) };
    });
    const data = await snapshot();
    assert.equal(data.email, email);
    assert.equal(data.courses.length, 1);
    assert.equal(data.courses[0].name, course);
    courseId = data.courses[0].id;
    assert(uuid.test(courseId));
    if (!seed) assert.equal(courseId, before.courseId);
    if (termProof) {
      stage = "checking explicit term metadata in the installed app";
      const term = await page.evaluate(async ({courseId, label, migrated})=>{
        const load = async () => {
          const res = await fetch("/api/data", {cache:"no-store"});
          if (!res.ok) throw Error("No term snapshot");
          const row = (await res.json()).courses.find(c=>c.id===courseId);
          if (!row) throw Error("No original synthetic course");
          return Object.hasOwn(row,"term_label") ? row.term_label : "absent";
        };
        const before = await load();
        if (!migrated || before!==null) return {before};
        const res = await fetch("/api/courses/"+encodeURIComponent(courseId)+"/term",{
          method:"PUT",headers:{"Content-Type":"application/json"},
          body:JSON.stringify({term_label:label,expected_term_label:null}),redirect:"error",
        });
        if (!res.ok) throw Error("Could not label the original course");
        return {before,after:await load()};
      },{courseId,label:termFixture,migrated:!seed&&!restore});
      assert.deepEqual(term, seed||restore ? {before:"absent"} : {before:null,after:termFixture});
    }
    if (managedPdf) {
      // Match the established installed smoke: reload after the new course is
      // committed so Library resolves a fresh persisted account/course snapshot.
      stage = "reloading seeded account for PDF";
      if (seed) {
        await page.reload();
        await expect(personal).toBeVisible();
      }
      stage = "opening installed Library for PDF";
      await navigate("Library");
      if (seed) {
        stage = "checking pinned PDF fixture";
        const fixture = await checkpointBytes(pdfFixture.source, pdfFixture.bytes);
        assert.equal(createHash("sha256").update(fixture).digest("hex"), pdfFixture.sha256);
        stage = "opening exact PDF import control";
        await page.getByText("Import PDF", { exact: true }).click();
        stage = "selecting pinned PDF file in Library";
        await page.getByLabel("PDF file · up to 10 MB and 200 pages").setInputFiles(pdfFixture.source);
        stage = "submitting PDF to synthetic course";
        await page.getByRole("button", { name: "Save PDF", exact: true }).click();
        stage = "waiting for managed PDF text result";
        await expect(page.getByText("PDF text indexing finished.", { exact: true })).toBeVisible({ timeout: 20000 });
      } else {
        stage = "choosing the retained managed PDF";
        await page.getByRole("button", { name: /blank-page\.pdf/ }).click();
      }
      stage = "rendering retained managed PDF first page";
      await expect(page.getByRole("figure", { name: "Original page 1" })).toBeVisible({ timeout: 20000 });
      stage = "checking installed managed PDF bytes and identity";
      const observed = await page.evaluate(async ({courseId, maxBytes}) => {
        const listing = await fetch("/api/library?course_id=" + encodeURIComponent(courseId), {cache:"no-store"});
        if (!listing.ok) return { failure: "managed PDF source listing" };
        const result = await listing.json();
        // Other Library item kinds are projections, not duplicate managed originals.
        const documents = result.documents.filter(document => document.kind === "pdf");
        if (documents.length !== 1 || documents[0].revisions.length !== 1) return { failure: "managed PDF source inventory" };
        const doc = documents[0], rev = doc.revisions[0];
        const part = await fetch("/api/library/revisions/" + encodeURIComponent(rev.id) + "/parts/0", {cache:"no-store"});
        if (!part.ok) return { failure: "managed PDF original response" };
        if (rev.byte_length !== maxBytes) return { failure: "managed PDF listed byte length" };
        const bytes = new Uint8Array(await part.arrayBuffer());
        if (bytes.length !== maxBytes) return { failure: "managed PDF downloaded byte length" };
        const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
        const sha256 = Array.from(digest, b => b.toString(16).padStart(2, "0")).join("");
        return { documentId:doc.id, revisionId:rev.id, courseId:doc.course_id,
          name:doc.name, sha256, indexedHash:rev.sha256, pageCount:rev.page_count };
      }, {courseId, maxBytes:pdfFixture.bytes});
      if (["managed PDF source listing", "managed PDF source inventory", "managed PDF original response",
        "managed PDF listed byte length", "managed PDF downloaded byte length"].includes(observed.failure)) {
        stage = observed.failure;
        assert.fail();
      }
      stage = "managed PDF record identifiers";
      assert(uuid.test(observed.documentId) && uuid.test(observed.revisionId));
      stage = "managed PDF course title and page identity";
      assert(observed.courseId === courseId && observed.name === pdfFixture.name && observed.pageCount === pdfFixture.pages);
      stage = "managed PDF exact original fingerprint";
      assert(observed.sha256 === pdfFixture.sha256 && observed.indexedHash === pdfFixture.sha256);
      pdf = { documentId:observed.documentId, revisionId:observed.revisionId, courseId,
        sha256:observed.sha256, bytes:pdfFixture.bytes };
      if (!seed) assert.deepEqual(pdf, before.pdf);
      // The B-only record still belongs to the original upgrade profile, not to the restore.
      if (recovery && !seed) await navigate("My courses");
    }
    if (recovery && !seed) {
      await addCourse(bCourse);
      await expect(page.getByRole("heading", { name: bCourse, exact: true })).toBeVisible();
      const next = await snapshot();
      assert.equal(next.email, email);
      assert.equal(next.courses.length, 2);
      assert.equal(next.courses.find(c => c.name === course)?.id, courseId);
      bOnlyCourseId = next.courses.find(c => c.name === bCourse)?.id;
      assert(uuid.test(bOnlyCourseId) && bOnlyCourseId !== courseId);
    }
    if (restore) {
      await expect(page.getByRole("heading", { name: bCourse, exact: true })).toHaveCount(0);
    }
    if (recovery) {
      stage = "creating full synthetic recovery point in the packaged app";
      await navigate("Settings");
      await page.getByRole("button", { name: "Back up now", exact: true }).click();
      await expect(page.getByText("Local backup verified.", { exact: true })).toBeVisible({ timeout: 20000 });
      backupVisit = manualBackupObservation(await page.evaluate(async () =>
        (await fetch("/local-status",{cache:"no-store"})).json()));
    }
  } finally { await app?.close(); }
  stage = "retaining and verifying fixture recovery evidence";
  const courses = [{ name: course, id: courseId }];
  if (bOnlyCourseId) courses.push({ name: bCourse, id: bOnlyCourseId });
  const schema = seed || restore ? schemaA : schemaB;
  const backup = recovery ? await holdCheckpoint(profile, backupVisit.iso, seed ? checkpointA : checkpointB, email, courses, pdf, schema, backupVisit.pool) : undefined;
  if (seed || recovery) await writeFile(seed ? ledger : bLedger, JSON.stringify({ ownership, version, courseId, bOnlyCourseId, backup, pdf, schema }), { flag: "wx", mode: 0o600 });
  if (restore) {
    // Re-check the retained evidence after GUI recovery; never open A on the B profile.
    assert.deepEqual(await inspectCheckpoint(checkpointA, email, courses, pdf, schemaA), before.backup);
    assert.deepEqual(await inspectCheckpoint(checkpointB, email, [...courses, { id: after.bOnlyCourseId, name: bCourse }], pdf, schemaB), after.backup);
  }
  return { phase, version, runId, courseId,
    result: seed ? "synthetic-profile-seeded" : restore ? "a-checkpoint-restored-on-fresh-profile" : "same-synthetic-course-visible",
    ...(managedPdf ? { managedPdfVerified: true } : {}),
    ...(migrationProof ? { verifiedSchema: schema } : {}),
    ...(recovery ? { checkpoint: seed ? "a-only" : "a-plus-b", bOnlyCourseId } : {}),
    ...(restore ? { bOnlyCourseId: after.bOnlyCourseId, bOnlyAbsent: true, retainedCheckpointsUnchanged: true } : {}),
    scope: "Synthetic packaged app/profile observation; not OS inventory, whole-profile rollback or real-user recovery." };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try { console.log(JSON.stringify(await run(process.argv.slice(2)))); }
  catch { console.error("Installed-profile rehearsal did not pass: " + stage + ". No profile cleanup was performed."); process.exitCode = 1; }
}
