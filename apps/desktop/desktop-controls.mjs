import { lstat, open } from "node:fs/promises";
import { constants, existsSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { createHash, randomUUID } from "node:crypto";
import path from "node:path";

const languages = new Set(["en", "de", "vi"]);
const quotaGiB = new Set([1, 2, 4, 8]);
const gibibyte = 1024 ** 3;

const recoveryCopy = {
  en: { cancel: "Cancel", import: "Import backup", date: "Recorded date", courses: "Courses", items: "Workspace items",
    message: "Import this backup into UniLens?", notice: "These details come from the backup manifest and have not yet been verified. This imports all local accounts.",
    legacy: "This older backup does not include a fingerprint for its secrets file." },
  de: { cancel: "Abbrechen", import: "Sicherung importieren", date: "Aufgezeichnetes Datum", courses: "Kurse", items: "Arbeitsbereichseinträge",
    message: "Diese Sicherung in UniLens importieren?", notice: "Diese Angaben stammen aus dem Sicherungsmanifest und wurden noch nicht geprüft. Alle lokalen Konten werden importiert.",
    legacy: "Diese ältere Sicherung enthält keinen Fingerabdruck für ihre Geheimnisdatei." },
  vi: { cancel: "Hủy", import: "Nhập bản sao lưu", date: "Ngày được ghi", courses: "Khóa học", items: "Mục công việc",
    message: "Nhập bản sao lưu này vào UniLens?", notice: "Các thông tin này lấy từ tệp kê khai và chưa được xác minh. Tất cả tài khoản cục bộ sẽ được nhập.",
    legacy: "Bản sao lưu cũ này không có dấu vân tay của tệp dữ liệu bí mật." },
};

export async function inspectSelectedBackup(directory) {
  const parent = await lstat(directory);
  if (!parent.isDirectory() || parent.isSymbolicLink()) throw Error("Unavailable backup directory");
  const file = path.join(directory, "manifest.json");
  const before = await lstat(file);
  const maxBytes = 2 * 1024 * 1024;
  if (!before.isFile() || before.size < 1 || before.size > maxBytes) throw Error("Invalid backup manifest");
  const fd = await open(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
  const stable = (x, y) => x.dev === y.dev && x.ino === y.ino && x.size === y.size &&
    x.mtimeMs === y.mtimeMs && x.ctimeMs === y.ctimeMs;
  try {
    const initial = await fd.stat();
    if (!initial.isFile() || !stable(before, initial)) throw Error("Backup manifest changed");
    const bytes = Buffer.alloc(initial.size);
    for (let offset = 0; offset < bytes.length;) {
      const { bytesRead } = await fd.read(bytes, offset, bytes.length - offset, offset);
      if (!bytesRead) throw Error("Incomplete backup manifest");
      offset += bytesRead;
    }
    const afterParent = await lstat(directory);
    if (!stable(initial, await fd.stat()) || !stable(initial, await lstat(file)) ||
        !afterParent.isDirectory() || !stable(parent, afterParent)) throw Error("Backup manifest changed");
    const manifest = JSON.parse(bytes.toString("utf8"));
    const positiveCount = (n) => Number.isSafeInteger(n) && n >= 0;
    const date = manifest?.created_at;
    if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(date) ||
        !Number.isFinite(Date.parse(date)) || new Date(date).toISOString() !== date ||
        !positiveCount(manifest.counts?.courses) || !positiveCount(manifest.counts?.items)) throw Error("Invalid backup summary");
    const legacy = !Object.hasOwn(manifest, "manifest_version") && !Object.hasOwn(manifest, "secrets_file");
    const secrets = manifest.secrets_file;
    if (!legacy && (manifest.manifest_version !== 2 || !Number.isSafeInteger(secrets?.bytes) ||
        secrets.bytes < 1 || secrets.bytes > 8192 || typeof secrets.sha256 !== "string" ||
        !/^[0-9a-f]{64}$/.test(secrets.sha256))) throw Error("Invalid backup metadata");
    return { date, courses: manifest.counts.courses, items: manifest.counts.items, legacy,
      digest: createHash("sha256").update(bytes).digest("hex") };
  } finally { await fd.close(); }
}

export function readDesktopPreferences(profile, locale) {
  const file = path.join(profile, "desktop-preferences.json");
  const requested = locale.split("-")[0];
  const defaults = { language: languages.has(requested) ? requested : "en", storageGiB: 2, localModel: null };
  try {
    const stored = JSON.parse(readFileSync(file, "utf8"));
    return {
      language: languages.has(stored?.language) ? stored.language : defaults.language,
      storageGiB: quotaGiB.has(stored?.storageGiB) ? stored.storageGiB : defaults.storageGiB,
      localModel: typeof stored?.localModel === "string" && stored.localModel.length <= 100 ? stored.localModel : null,
    };
  } catch (error) {
    if (error.code === "ENOENT" || error instanceof SyntaxError) return defaults;
    throw error;
  }
}

function writeDesktopPreferences(profile, prefs) {
  const file = path.join(profile, "desktop-preferences.json");
  const draft = path.join(profile, `.desktop-preferences-${randomUUID()}.tmp`);
  try {
    writeFileSync(draft, JSON.stringify(prefs), { mode: 0o600, flag: "wx" });
    renameSync(draft, file);
  } finally {
    rmSync(draft, { force: true });
  }
}

export function registerDesktopControls({ ipcMain, dialog, app, window, server, db, managedFiles, applyDesktopWorkspaceLimits, backups, profile,
  importedDirectory, migrationsDir, preferences, importLegacyWorkspace, inspectDesktopModels, verifyDesktopModel, testDesktopModel, setModel, modelTransfers,
  credentials, runtime, getDiagnostics, onLanguageChange, openOllamaSetup }) {
  let importing;
  let imported = false;
  let updatingLimit = false;
  let prefs = preferences;
  let modelRequest = 0;
  const hasAccount = async () => Boolean(await db.prepare("SELECT 1 FROM users LIMIT 1").first());
  function ownFrame(event) {
    return !window.isDestroyed() && event.sender === window.webContents &&
      event.senderFrame === window.webContents.mainFrame &&
      new URL(event.senderFrame.url).origin === server.origin;
  }
  async function importBackup() {
    if (imported || existsSync(importedDirectory) || await hasAccount()) return "occupied";
    const selected = await dialog.showOpenDialog(window, { properties: ["openDirectory"] });
    if (selected.canceled || selected.filePaths.length !== 1) return "cancelled";
    let resumeWrites;
    try {
      const source = selected.filePaths[0];
      const preview = await inspectSelectedBackup(source);
      const language = prefs.language;
      const copy = recoveryCopy[language] ?? recoveryCopy.en;
      const date = new Intl.DateTimeFormat(language, { dateStyle: "medium", timeStyle: "long", timeZone: "UTC" })
        .format(new Date(preview.date));
      const number = new Intl.NumberFormat(language);
      const { response } = await dialog.showMessageBox(window, {
        type: "question", noLink: true, buttons: [copy.cancel, copy.import], defaultId: 0, cancelId: 0,
        message: copy.message,
        detail: [copy.notice, "", copy.date + ": " + date, copy.courses + ": " + number.format(preview.courses),
          copy.items + ": " + number.format(preview.items), ...(preview.legacy ? ["", copy.legacy] : [])].join("\n"),
      });
      if (response !== 1) return "cancelled";
      resumeWrites = await server.pauseWrites();
      if (await hasAccount()) return "occupied";
      await importLegacyWorkspace(source, importedDirectory, {
        expectedManifestDigest: preview.digest,
        migrationsDir, maxDatabaseBytes: prefs.storageGiB * gibibyte,
      });
      imported = true;
      return "ready";
    } catch {
      return "failed";
    } finally {
      if (!imported) resumeWrites?.();
    }
  }
  const actions = {
    "desktop:profile": async () => ({ ...prefs, firstRun: !(await hasAccount()) }),
    "desktop:language": (value) => {
      if (!languages.has(value)) return false;
      const next = { ...prefs, language: value };
      writeDesktopPreferences(profile, next);
      prefs = next;
      onLanguageChange?.(value);
      return true;
    },
    "desktop:storage-limit": async (value) => {
      if (!quotaGiB.has(value) || importing || imported || updatingLimit) return false;
      updatingLimit = true;
      const bytes = value * gibibyte;
      const previousGiB = prefs.storageGiB;
      const previousBytes = previousGiB * gibibyte;
      const managedUsed = managedFiles?.totalBytes() ?? 0;
      const dbBytes = bytes - managedUsed;
      const previousDbBytes = Math.max(4096, previousBytes - managedUsed);
      try {
        if (dbBytes < 4096) return false;
        try {
          managedFiles?.setStorageLimit(bytes);
        } catch (error) {
          if (error instanceof RangeError) return false;
          throw error;
        }
        try {
          db.setStorageLimit(dbBytes);
        } catch (error) {
          try { managedFiles?.setStorageLimit(previousBytes); } catch { /* retain previous state */ }
          if (error instanceof RangeError) return false;
          throw error;
        }
        try {
          await applyDesktopWorkspaceLimits?.(db, value);
          // Re-read latest prefs after await so concurrent language/model changes are not clobbered.
          const next = { ...prefs, storageGiB: value };
          writeDesktopPreferences(profile, next);
          prefs = next;
        } catch (error) {
          try { managedFiles?.setStorageLimit(previousBytes); } catch { /* ignore */ }
          try { db.setStorageLimit(previousDbBytes); } catch { /* ignore */ }
          try { await applyDesktopWorkspaceLimits?.(db, previousGiB); } catch { /* ignore */ }
          throw error;
        }
        return true;
      } finally {
        updatingLimit = false;
      }
    },
    "desktop:backup": () => backups.check(true),
    "desktop:model-status": () => inspectDesktopModels(),
    "desktop:model-test": (name) => testDesktopModel ? testDesktopModel(name) : Promise.resolve({ ok: false, reason: "runtime-unavailable" }),
    "desktop:model-transfer": () => modelTransfers.status(),
    "desktop:model-download": (name) => modelTransfers.start(name),
    "desktop:model-cancel": () => modelTransfers.cancel(),
    "desktop:model-remove": (name) => prefs.localModel === name ? false : modelTransfers.remove(name),
    "desktop:cloud-status": () => credentials.status(),
    "desktop:cloud-save": (key) => credentials.save(key),
    "desktop:cloud-clear": () => credentials.clear(),
    "desktop:runtime-start": async () => {
      const result = await runtime.start();
      if ((result === "started" || result === "already-running") && prefs.localModel) {
        if (await verifyDesktopModel(prefs.localModel)) setModel(prefs.localModel);
      }
      return result;
    },
    "desktop:runtime-setup": () => openOllamaSetup(),
    "desktop:diagnostics": async () => (getDiagnostics ? getDiagnostics(prefs) : null),
    "desktop:model-select": async (value) => {
      const request = ++modelRequest;
      if (value !== null && !(await verifyDesktopModel(value))) return false;
      if (request !== modelRequest) return false;
      const next = { ...prefs, localModel: value };
      writeDesktopPreferences(profile, next);
      prefs = next;
      setModel(value);
      return true;
    },
    "desktop:import": () => {
      if (importing) return "busy";
      importing = importBackup().finally(() => { importing = undefined; });
      return importing;
    },
    "desktop:restart-import": () => {
      if (!imported) return false;
      setImmediate(() => {
        const appImage = process.platform === "linux" ? process.env.APPIMAGE : undefined;
        if (typeof appImage === "string" && path.isAbsolute(appImage) && existsSync(appImage)) {
          app.relaunch({ execPath: appImage });
        } else {
          app.relaunch();
        }
        app.quit();
      });
      return true;
    },
  };
  for (const [channel, action] of Object.entries(actions)) {
    ipcMain.handle(channel, (event, value) => {
      if (!ownFrame(event)) throw new Error("This desktop action requires the local workspace window");
      return action(value);
    });
  }
  return async () => {
    for (const channel of Object.keys(actions)) ipcMain.removeHandler(channel);
    await importing;
  };
}
