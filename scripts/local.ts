import { localQueries } from "../apps/api/local-queries";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { getPlatformProxy } from "wrangler";
import { z } from "zod";
import { localDatabase, localRequest } from "./local-database";
import { createBackup, findDatabase, verifyBackup } from "./backup";
import {
  folderInput,
  connectMaterialFolder,
  syncMaterialFolder,
} from "./material-folders";

const root = path.resolve(import.meta.dirname, ".."),
  local = path.join(root, ".wrangler", "local");
process.chdir(root);
const configPath = path.join(local, "config.json");
const configInput = z.object({
  user_id: z.string().uuid(),
  material_folders: z.array(folderInput).max(50).default([]),
});
if (process.argv[2] === "--connect-material-folder") {
  const config = configInput.parse(
    JSON.parse(fs.readFileSync(configPath, "utf8")),
  );
  if (!process.argv[3] || !process.argv[4])
    throw new Error("Supply a module ID and its download folder");
  const connection = await getPlatformProxy<{ SESSION_SECRET: string }>({
    remoteBindings: false,
  });
  try {
    const folder = await connectMaterialFolder(
      localDatabase(connection.env.SESSION_SECRET),
      config.user_id,
      process.argv[3],
      process.argv[4],
    );
    config.material_folders = [
      ...config.material_folders.filter(
        (f) => f.source_id !== folder.source_id,
      ),
      folder,
    ];
    configInput.parse(config);
    fs.writeFileSync(configPath + ".tmp", JSON.stringify(config));
    fs.renameSync(configPath + ".tmp", configPath);
    console.log(
      "Course folder connected. The local runner will read its PDFs automatically.",
    );
  } finally {
    await connection.dispose();
  }
  process.exit(0);
}
if (process.argv[2] === "--backup") {
  const proxy = await getPlatformProxy<{
    DB: D1Database;
    SESSION_SECRET: string;
    FEED_SECRET: string;
  }>({ remoteBindings: false });
  try {
    const result = await createBackup(
      findDatabase(path.join(root, ".wrangler/state/v3/d1")),
      path.join(local, "manual-backups"),
      {
        SESSION_SECRET: proxy.env.SESSION_SECRET,
        FEED_SECRET: proxy.env.FEED_SECRET,
      },
    );
    console.log(
      JSON.stringify({ verified: true, created_at: result.created_at }),
    );
  } finally {
    await proxy.dispose();
  }
  process.exit(0);
}
if (process.argv[2] === "--verify") {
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
const { user_id } = configInput.parse(
  JSON.parse(fs.readFileSync(configPath, "utf8")),
);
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
let proxy:
  | Awaited<
      ReturnType<
        typeof getPlatformProxy<{
          DB: D1Database;
          SESSION_SECRET: string;
          FEED_SECRET: string;
        }>
      >
    >
  | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;
let materialTimer: ReturnType<typeof setTimeout> | undefined;
let stopping = false;
async function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  status.heartbeat = "1970-01-01T00:00:00.000Z";
  fs.writeFileSync(statusPath, JSON.stringify(status));
  clearTimeout(timer);
  clearTimeout(materialTimer);
  for (const child of children) child.kill();
  await proxy?.dispose();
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
  proxy = await getPlatformProxy<{
    DB: D1Database;
    SESSION_SECRET: string;
    FEED_SECRET: string;
  }>({ remoteBindings: false });
  const database = localDatabase(proxy.env.SESSION_SECRET);
  if (!(await database.prepare(localQueries.user).bind(user_id).first()))
    throw new Error("Local workspace not found");
  let backupAttempt = 0;
  let materialPass: Promise<void>;
  async function tick() {
    if (stopping || !proxy) return;
    writeStatus();
    if (
      (!status.last_backup ||
        Date.now() - Date.parse(status.last_backup) >= 86400000) &&
      Date.now() - backupAttempt >= 3600000
    ) {
      backupAttempt = Date.now();
      try {
        const result = await createBackup(
          findDatabase(path.join(root, ".wrangler", "state", "v3", "d1")),
          path.join(local, "backups"),
          {
            SESSION_SECRET: proxy.env.SESSION_SECRET,
            FEED_SECRET: proxy.env.FEED_SECRET,
          },
        );
        status.last_backup = result.created_at;
        status.backup_failed = false;
      } catch {
        status.backup_failed = true;
      }
      writeStatus();
    }
    try {
      const result = (await localRequest(proxy.env.SESSION_SECRET, "check", {
        user_id,
      })) as { attempted: number; failed: number };
      if (result.attempted) {
        status.last_check = new Date().toISOString();
        status.check_failed = result.failed > 0;
      }
    } catch {
      status.check_failed = true;
    }
    writeStatus();
    if (process.argv.includes("--once")) {
      await materialPass;
      await stop();
    } else timer = setTimeout(tick, 60000);
  }
  async function scanMaterials() {
    if (stopping) return;
    let materialPending = false;
    let materialFailed = false;
    try {
      const config = configInput.parse(
        JSON.parse(fs.readFileSync(configPath, "utf8")),
      );
      if (config.user_id !== user_id)
        throw new Error("Workspace changed; restart UniLens");
      for (const folder of config.material_folders) {
        const result = await syncMaterialFolder(database, user_id, folder);
        if (result?.failed) materialFailed = true;
        if (result?.pending) materialPending = true;
        writeStatus();
      }
      status.last_material_check = new Date().toISOString();
      status.material_check_failed = materialFailed;
    } catch {
      status.material_check_failed = true;
      console.error(
        "Local course folders could not be checked. Inspect the local configuration and Sources.",
      );
    }
    if (!stopping) {
      writeStatus();
      if (!process.argv.includes("--once"))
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
