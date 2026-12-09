import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { statfs } from "node:fs/promises";
import { totalmem } from "node:os";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import { app, BrowserWindow, dialog, ipcMain, Menu, nativeImage, safeStorage, session, shell, Tray } from "electron";
import { startDesktopBackups } from "./background.mjs";
import { createCourseCredentials } from "./cloud-key.mjs";
import { openD1Database } from "./d1-adapter.mjs";
import { readDesktopPreferences, registerDesktopControls } from "./desktop-controls.mjs";
import { createDesktopRuntime } from "./ollama-runtime.mjs";
import { desktopAccessHeader, startDesktopServer } from "./server.mjs";

if (process.platform !== "win32") process.umask(process.umask() | 0o077);
const desktopDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(desktopDir, "..", "..");
const resources = app.isPackaged ? process.resourcesPath : rootDir;
const distDir = path.join(resources, app.isPackaged ? "app" : "dist");
const migrationsDir = path.join(resources, "migrations");

// A separate Chromium profile can be selected before startup, including for package verification.
const alternateProfile = app.commandLine.getSwitchValue("user-data-dir");
if (alternateProfile && path.isAbsolute(alternateProfile)) {
  mkdirSync(alternateProfile, { recursive: true, mode: 0o700 });
  app.setPath("userData", alternateProfile);
}

function localSecrets(file, database, parse) {
  try {
    return parse(JSON.parse(readFileSync(file, "utf8")));
  } catch (error) {
    if (error.code !== "ENOENT" || existsSync(database)) throw error;
    const secrets = { SESSION_SECRET: randomBytes(32).toString("base64url"), FEED_SECRET: randomBytes(32).toString("base64url") };
    writeFileSync(file, JSON.stringify(secrets), { flag: "wx", mode: 0o600 });
    return secrets;
  }
}

function showMainWindow() {
  const [window] = BrowserWindow.getAllWindows();
  if (!window) return;
  if (window.isMinimized()) window.restore();
  window.show();
  window.focus();
}

function trayLabelsFor(language) {
  const labels = {
    de: ["UniLens öffnen", "Fenster ausblenden", "UniLens beenden"],
    vi: ["Mở UniLens", "Ẩn cửa sổ", "Thoát UniLens"],
  };
  return labels[language] ?? ["Open UniLens", "Hide window", "Quit UniLens"];
}

function createTray(window, initialLanguage) {
  let tray;
  const setLanguage = (language) => {
    if (!tray || tray.isDestroyed()) return;
    const [open, hide, quit] = trayLabelsFor(language);
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: open, click: showMainWindow },
      { label: hide, click: () => { if (!window.isDestroyed()) window.hide(); } },
      { type: "separator" },
      { label: quit, click: () => app.quit() },
    ]));
  };
  try {
    tray = new Tray(nativeImage.createFromPath(path.join(distDir, "icon-192.png")).resize({ width: 24 }));
    tray.setToolTip("UniLens");
    setLanguage(initialLanguage);
    tray.on("click", showMainWindow);
    return { tray, setLanguage };
  } catch {
    tray?.destroy();
    return null;
  }
}

async function start() {
  const profile = app.getPath("userData");
  const { default: api, applyDesktopWorkspaceLimits, createBackup, createDesktopModelTransfers, createManagedFileStore, databaseSizeOrZero, desktopDatabaseName,
    desktopFilesDirName, desktopSecretsName, importLegacyWorkspace,
    inspectDesktopModels, parseDesktopSecrets, readPackagedBuild, requireLocalOllama, testDesktopModel, verifyDesktopModel } = await import("./build/api.mjs");
  const importedDirectory = path.join(profile, "imported-workspace");
  const defaultDirectory = existsSync(path.join(profile, desktopDatabaseName)) ? profile : path.join(profile, "workspace");
  const directory = existsSync(path.join(importedDirectory, desktopDatabaseName)) ? importedDirectory : defaultDirectory;
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const database = path.join(directory, desktopDatabaseName);
  const secrets = localSecrets(path.join(directory, desktopSecretsName), database, parseDesktopSecrets);
  const preferences = readDesktopPreferences(profile, app.getLocale());
  const modelTransfers = createDesktopModelTransfers(profile);
  const runtime = createDesktopRuntime(profile, { verifyLocal: requireLocalOllama });
  const storageBytes = preferences.storageGiB * 1024 ** 3;
  const managedFilesDir = path.join(directory, desktopFilesDirName);
  let db;
  const managedFiles = createManagedFileStore(managedFilesDir, {
    maxTotalBytes: storageBytes,
    getDatabaseBytes: () => databaseSizeOrZero(database),
    onUsageChange(managedBytes, limitBytes) {
      try {
        db?.setStorageLimit(Math.max(4096, limitBytes - managedBytes));
      } catch {
        // Best-effort tightening; put() already checked the combined DB + files budget.
      }
    },
  });
  await managedFiles.pruneTempFiles();
  db = openD1Database(database, {
    migrationsDir,
    maxDatabaseBytes: Math.max(4096, storageBytes - managedFiles.totalBytes()),
  });
  await applyDesktopWorkspaceLimits(db, preferences.storageGiB);
  const bindings = { ...secrets, DB: db, LIBRARY_FILES: managedFiles, DESKTOP_REMINDER_RECEIPTS: true };
  const credentials = createCourseCredentials({ profile, safeStorage, bindings });
  let configuredModel = preferences.localModel;
  const setModel = (model) => {
    configuredModel = model;
    bindings.LOCAL_AI_MODEL = model ?? undefined;
  };
  if (configuredModel) {
    const saved = configuredModel;
    void verifyDesktopModel(saved).then((verified) => {
      if (verified && configuredModel === saved) setModel(saved);
    });
  }
  const backups = startDesktopBackups({
    db, database, directory: path.join(profile, "backups"), secrets, createBackup, managedFilesDir,
  });
  const accessKey = randomBytes(32).toString("base64url");
  let server;
  try {
    server = await startDesktopServer({
      api, appDir: distDir, bindings, accessKey, getLocalStatus: backups.status,
    });
  } catch (error) {
    await backups.stop();
    db.close();
    throw error;
  }
  const { origin } = server;
  const desktopSession = session.defaultSession;
  desktopSession.webRequest.onBeforeSendHeaders({ urls: ["http://127.0.0.1/*"] }, (details, respond) => {
    const headers = details.requestHeaders;
    if (new URL(details.url).origin === origin) headers[desktopAccessHeader] = accessKey;
    respond({ requestHeaders: headers });
  });

  const window = new BrowserWindow({
    width: 1280, height: 800, show: false, backgroundColor: "#264f45",
    webPreferences: {
      contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false,
      preload: path.join(desktopDir, "preload.cjs"),
    },
  });
  function localNotification(contents, permission, requestingUrl, isMainFrame) {
    return permission === "notifications" && isMainFrame && !window.isDestroyed() && contents === window.webContents &&
      typeof requestingUrl === "string" && (requestingUrl === origin || requestingUrl.startsWith(`${origin}/`));
  }
  desktopSession.setPermissionCheckHandler((contents, permission, requestingOrigin, details) =>
    localNotification(contents, permission, requestingOrigin, details.isMainFrame));
  desktopSession.setPermissionRequestHandler((contents, permission, respond, details) =>
    respond(localNotification(contents, permission, details.requestingUrl, details.isMainFrame)));
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  const restrictNavigation = (event) => {
    if (new URL(event.url).origin !== origin) event.preventDefault();
  };
  window.webContents.on("will-navigate", restrictNavigation);
  window.webContents.on("will-redirect", restrictNavigation);
  const trayControl = createTray(window, preferences.language);
  const getDiagnostics = async (currentPrefs) => {
    const [cloudStatus, runtimeInfo, freeDisk] = await Promise.all([
      credentials.status().catch(() => ({ available: false })),
      runtime.inspect().catch(() => ({ state: "not-installed", installed: false })),
      statfs(profile).then((s) => Math.round(((s.bavail * s.bsize) / 1024 ** 3) * 10) / 10).catch(() => null),
    ]);
    return {
      appVersion: app.getVersion(),
      buildIdentity: readPackagedBuild(app.isPackaged && app.getAppPath() === path.join(process.resourcesPath, "app.asar"), process.resourcesPath, app.getVersion()),
      platform: process.platform,
      packaged: app.isPackaged,
      sandboxEnabled: !app.commandLine.hasSwitch("no-sandbox"),
      trayAvailable: Boolean(trayControl),
      keyringAvailable: Boolean(cloudStatus.available),
      storageGiB: currentPrefs.storageGiB,
      managedBytes: managedFiles.totalBytes(),
      databaseBytes: databaseSizeOrZero(database),
      freeDiskGiB: freeDisk,
      memoryGiB: Math.round((totalmem() / 1024 ** 3) * 10) / 10,
      ollamaState: runtimeInfo.state,
    };
  };
  const closeControls = registerDesktopControls({ ipcMain, dialog, app, window, server, db, managedFiles, applyDesktopWorkspaceLimits, backups, profile,
    importedDirectory, migrationsDir, preferences, importLegacyWorkspace,
    inspectDesktopModels: async () => inspectDesktopModels(undefined, {
      storageDirectory: profile,
      runtimeState: (await runtime.inspect()).state,
    }),
    verifyDesktopModel, testDesktopModel, setModel, modelTransfers,
    credentials, runtime, getDiagnostics,
    onLanguageChange: (language) => trayControl?.setLanguage(language),
    openOllamaSetup: () => shell.openExternal("https://ollama.com/download") });
  let shuttingDown = false;
  let drained = false;
  app.on("before-quit", (event) => {
    if (drained) return;
    event.preventDefault();
    if (shuttingDown) return;
    shuttingDown = true;
    trayControl?.tray?.destroy();
    void Promise.allSettled([closeControls(), backups.stop(), server.close(), modelTransfers.stop(), credentials.stop(), runtime.stop()]).then(() => {
      try {
        db.close();
      } catch {
        console.error("The workspace could not be closed cleanly.");
      } finally {
        drained = true;
        app.quit();
      }
    });
  });
  await window.loadURL(origin);
  window.show();
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", showMainWindow);
  app.on("window-all-closed", () => app.quit());
  app.whenReady().then(start).catch(() => {
    dialog.showErrorBox("UniLens", "UniLens could not open the local workspace. Keep your app data and contact support.");
    app.exit(1);
  });
}
