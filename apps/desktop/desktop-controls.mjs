import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import path from "node:path";

const languages = new Set(["en", "de", "vi"]);
const quotaGiB = new Set([1, 2, 4, 8]);
const gibibyte = 1024 ** 3;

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
    const resumeWrites = await server.pauseWrites();
    try {
      if (await hasAccount()) return "occupied";
      await importLegacyWorkspace(selected.filePaths[0], importedDirectory, {
        migrationsDir, maxDatabaseBytes: prefs.storageGiB * gibibyte,
      });
      imported = true;
      return "ready";
    } catch {
      return "failed";
    } finally {
      if (!imported) resumeWrites();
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
