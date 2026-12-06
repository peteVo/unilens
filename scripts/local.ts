import { localQueries } from "../apps/api/local-queries";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { getPlatformProxy } from "wrangler";
import { localDatabase, localRequest } from "./local-database";
import { createBackup, findDatabase, verifyBackup } from "./backup";
import { connectMaterialFolder, readLocalPdf, syncMaterialFolder } from "./material-folders";
import {
  configureLocalAccount,
  loadLocalConfig,
  protectLocalDirectory,
  writeLocalFolderConfig,
} from "./local-config";

const root = path.resolve(import.meta.dirname, ".."),
  local = path.join(root, ".wrangler", "local");
process.chdir(root);
// Local operation can use Miniflare's built-in request metadata offline.
process.env.CLOUDFLARE_CF_FETCH_ENABLED ??= "false";
if (process.platform !== "win32") process.umask(process.umask() | 0o077);
const configPath = path.join(local, "config.json");
const databasePath = path.join(root, ".wrangler", "state", "v3", "d1");
const command = process.argv[2];
const once = process.argv.includes("--once");

async function localSecrets() {
  // Only the loopback API owns the persistent D1 runtime.
  const proxy = await getPlatformProxy<{
    SESSION_SECRET: string;
    FEED_SECRET: string;
  }>({ remoteBindings: false, persist: false });
  try {
    const { SESSION_SECRET, FEED_SECRET } = proxy.env;
    return { SESSION_SECRET, FEED_SECRET };
  } finally {
    await proxy.dispose();
  }
}

if (command === "--configure") {
  const created = configureLocalAccount(
    configPath,
    findDatabase(databasePath),
    process.argv[3],
  );
  console.log(
    created
      ? "Local runner account configured."
      : "Local runner account already configured.",
  );
  process.exit(0);
}
if (command === "--connect-material-folder") {
  const config = loadLocalConfig(configPath);
  if (!process.argv[3] || !process.argv[4])
    throw new Error("Supply a module ID and its download folder");
  const { SESSION_SECRET } = await localSecrets();
  const folder = await connectMaterialFolder(
    localDatabase(SESSION_SECRET),
    config.user_id,
    process.argv[3],
    process.argv[4],
  );
  config.material_folders = [
    ...config.material_folders.filter((f) => f.source_id !== folder.source_id),
    folder,
  ];
  protectLocalDirectory(local);
  writeLocalFolderConfig(configPath, config);
  console.log(
    "Course folder connected. The local runner will read its PDFs automatically.",
  );
  process.exit(0);
}
if (command === "--backup") {
  protectLocalDirectory(local);
  const result = await createBackup(
    findDatabase(databasePath),
    path.join(local, "manual-backups"),
    await localSecrets(),
  );
  console.log(JSON.stringify({ verified: true, created_at: result.created_at }));
  process.exit(0);
}
if (command === "--verify") {
  const result = await verifyBackup(path.resolve(process.argv[3]));
  console.log(
    JSON.stringify({
      verified: true,
      created_at: result.created_at,
      counts: result.counts,
    }),
  );
  process.exit(0);
}
if (!fs.existsSync(path.join(root, "dist/index.html")))
  throw new Error(
    "Build UniLens with pnpm build before starting the local runner.",
  );
if (!fs.existsSync(configPath))
  throw new Error(
    "Create a local UniLens account and run pnpm local --configure <account-email>.",
  );
const { user_id } = loadLocalConfig(configPath);
protectLocalDirectory(local);
const lock = path.join(local, "runner.lock");
if (fs.existsSync(lock)) {
  const pid = Number(fs.readFileSync(lock, "utf8"));
  let alive = false;
  try {
    process.kill(pid, 0);
    alive = true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ESRCH") throw error;
  }
  if (alive) process.exit(0);
  fs.unlinkSync(lock);
}
fs.writeFileSync(lock, String(process.pid), { flag: "wx" });
const statusPath = path.join(local, "status.json");
const previous = fs.existsSync(statusPath)
  ? JSON.parse(fs.readFileSync(statusPath, "utf8"))
  : {};
const status = {
  heartbeat: "",
  last_check: previous.last_check ?? null,
  check_failed: previous.check_failed ?? false,
  last_backup: previous.last_backup ?? null,
  backup_failed: previous.backup_failed ?? false,
  last_material_check: previous.last_material_check ?? null,
  material_check_failed: previous.material_check_failed ?? false,
};
function writeStatus() {
  status.heartbeat = new Date().toISOString();
  fs.writeFileSync(statusPath + ".tmp", JSON.stringify(status));
  fs.renameSync(statusPath + ".tmp", statusPath);
}
writeStatus();
const children: ReturnType<typeof spawn>[] = [];
const log = fs.openSync(path.join(local, "runtime.log"), "a");
async function ensureServer(
  port: number,
  route: string,
  marker: string,
  command: string[],
) {
  try {
    const response = await fetch(`http://127.0.0.1:${port}${route}`, {
      signal: AbortSignal.timeout(2000),
    });
    if (!response.ok || !(await response.text()).includes(marker))
      throw new Error("Port is used by another application");
    return;
  } catch (error) {
    if (
      !(error instanceof TypeError) &&
      (error as Error).name !== "TimeoutError"
    )
      throw error;
  }
  const child = spawn(process.execPath, command, {
    cwd: root,
    windowsHide: true,
    stdio: ["ignore", log, log],
  });
  children.push(child);
  child.on("error", () => {
    console.error(
      "UniLens could not start a local server. See the local runtime log.",
    );
    void stop(1);
  });
  child.on("exit", () => {
    if (!stopping) void stop(1);
  });
  for (let attempt = 0; attempt < 30; attempt++) {
    if (child.exitCode !== null) throw new Error("Local server exited");
    try {
      const response = await fetch(`http://127.0.0.1:${port}${route}`, {
        signal: AbortSignal.timeout(2000),
      });
      if (response.ok && (await response.text()).includes(marker)) return;
    } catch {
      /* Wait for the local server to become ready. */
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error("Local server did not become ready");
}
let timer: ReturnType<typeof setTimeout> | undefined;
let materialTimer: ReturnType<typeof setTimeout> | undefined;
let materialPass: Promise<void> | undefined;
const materialStop = new AbortController();
let stopping = false;
async function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  clearTimeout(timer);
  clearTimeout(materialTimer);
  materialStop.abort();
  await materialPass?.catch(() => undefined);
  status.heartbeat = "1970-01-01T00:00:00.000Z";
  fs.writeFileSync(statusPath, JSON.stringify(status));
  for (const child of children) child.kill();
  if (
    fs.existsSync(lock) &&
    fs.readFileSync(lock, "utf8") === String(process.pid)
  )
    fs.unlinkSync(lock);
  process.exit(code);
}
process.on("SIGINT", () => void stop());
process.on("SIGTERM", () => void stop());
try {
  await ensureServer(8787, "/api/auth/options", "registration_open", [
    "node_modules/wrangler/bin/wrangler.js",
    "dev",
    "--ip",
    "127.0.0.1",
    "--port",
    "8787",
  ]);
  await ensureServer(5173, "/", "/assets/", [
    "node_modules/tsx/dist/cli.mjs",
    "scripts/local-server.ts",
  ]);
  const secrets = await localSecrets();
  const database = localDatabase(secrets.SESSION_SECRET);
  const materialDatabase = localDatabase(secrets.SESSION_SECRET, materialStop.signal);
  if (!(await database.prepare(localQueries.user).bind(user_id).first()))
    throw new Error("Local workspace not found");
  let backupAttempt = 0;
  async function tick() {
    if (stopping) return;
    writeStatus();
    if (
      (!status.last_backup ||
        Date.now() - Date.parse(status.last_backup) >= 86400000) &&
      Date.now() - backupAttempt >= 3600000
    ) {
      backupAttempt = Date.now();
      try {
        const result = await createBackup(
          findDatabase(databasePath),
          path.join(local, "backups"),
          secrets,
        );
        status.last_backup = result.created_at;
        status.backup_failed = false;
      } catch {
        status.backup_failed = true;
      }
      if (stopping) return;
      writeStatus();
    }
    try {
      const result = (await localRequest(secrets.SESSION_SECRET, "check", {
        user_id,
      })) as { attempted: number; failed: number };
      if (result.attempted) {
        status.last_check = new Date().toISOString();
        status.check_failed = result.failed > 0;
      }
    } catch {
      status.check_failed = true;
    }
    if (stopping) return;
    writeStatus();
    if (once) {
      await materialPass;
      await stop();
    } else timer = setTimeout(tick, 60000);
  }
  async function scanMaterials() {
    if (stopping) return;
    let materialPending = false;
    let materialFailed = false;
    try {
      const config = loadLocalConfig(configPath);
      if (config.user_id !== user_id)
        throw new Error("Workspace changed; restart UniLens");
      for (const folder of config.material_folders) {
        const result = await syncMaterialFolder(materialDatabase, user_id, folder, readLocalPdf, Date.now(), materialStop.signal);
        if (stopping) return;
        if (result?.failed) materialFailed = true;
        if (result?.pending) materialPending = true;
        writeStatus();
      }
      status.last_material_check = new Date().toISOString();
      status.material_check_failed = materialFailed;
    } catch {
      if (stopping) return;
      status.material_check_failed = true;
      console.error(
        "Local course folders could not be checked. Inspect the local configuration and Sources.",
      );
    }
    if (!stopping) {
      writeStatus();
      if (!once)
        materialTimer = setTimeout(
          () => {
            materialPass = scanMaterials();
          },
          materialPending ? 15000 : 60000,
        );
    }
  }

  materialPass = scanMaterials();
  await tick();
} catch {
  console.error(
    "Local UniLens setup failed. Check the local configuration, database and runtime log.",
  );
  await stop(1);
}
