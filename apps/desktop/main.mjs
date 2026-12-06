import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import { app, BrowserWindow, dialog, session } from "electron";
import { openD1Database } from "./d1-adapter.mjs";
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

function localSecrets(profile) {
  const file = path.join(profile, "local-secrets.json");
  try {
    const { SESSION_SECRET, FEED_SECRET } = JSON.parse(readFileSync(file, "utf8"));
    if (![SESSION_SECRET, FEED_SECRET].every((secret) => typeof secret === "string" && secret.length >= 32)
        || SESSION_SECRET === FEED_SECRET) throw new Error("The local secrets file is invalid.");
    return { SESSION_SECRET, FEED_SECRET };
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    const secrets = { SESSION_SECRET: randomBytes(32).toString("base64url"), FEED_SECRET: randomBytes(32).toString("base64url") };
    writeFileSync(file, JSON.stringify(secrets), { flag: "wx", mode: 0o600 });
    return secrets;
  }
}

async function start() {
  const profile = app.getPath("userData");
  mkdirSync(profile, { recursive: true, mode: 0o700 });
  const secrets = localSecrets(profile);
  const api = (await import("./build/api.mjs")).default;
  const db = openD1Database(path.join(profile, "unilens.db"), { migrationsDir });
  const accessKey = randomBytes(32).toString("base64url");
  let server;
  try {
    server = await startDesktopServer({ api, appDir: distDir, bindings: { ...secrets, DB: db }, accessKey });
  } catch (error) {
    db.close();
    throw error;
  }
  const { origin } = server;
  const desktopSession = session.defaultSession;
  desktopSession.setPermissionCheckHandler(() => false);
  desktopSession.setPermissionRequestHandler((_contents, _permission, respond) => respond(false));
  desktopSession.webRequest.onBeforeSendHeaders({ urls: ["http://127.0.0.1/*"] }, (details, respond) => {
    const headers = details.requestHeaders;
    if (new URL(details.url).origin === origin) headers[desktopAccessHeader] = accessKey;
    respond({ requestHeaders: headers });
  });

  const window = new BrowserWindow({
    width: 1280, height: 800, show: false, backgroundColor: "#264f45",
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false },
  });
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  const restrictNavigation = (event) => {
    if (new URL(event.url).origin !== origin) event.preventDefault();
  };
  window.webContents.on("will-navigate", restrictNavigation);
  window.webContents.on("will-redirect", restrictNavigation);
  app.once("will-quit", () => {
    server.close();
    db.close();
  });
  await window.loadURL(origin);
  window.show();
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => {
    const [window] = BrowserWindow.getAllWindows();
    if (!window) return;
    if (window.isMinimized()) window.restore();
    window.focus();
  });
  app.on("window-all-closed", () => app.quit());
  app.whenReady().then(start).catch(() => {
    dialog.showErrorBox("UniLens", "UniLens could not open the local workspace. Keep your app data and contact support.");
    app.exit(1);
  });
}
