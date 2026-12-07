import { spawn } from "node:child_process";
import { access, mkdir, stat } from "node:fs/promises";
import { constants } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";

const origin = "http://127.0.0.1:11434";

async function findInstalledOllama() {
  const local = process.env.LOCALAPPDATA;
  const programFiles = process.env.ProgramFiles;
  const candidates = process.platform === "linux"
    ? ["/usr/bin/ollama", "/usr/local/bin/ollama", path.join(homedir(), ".local", "bin", "ollama")]
    : process.platform === "win32"
      ? [
          ...(local ? [path.join(local, "Programs", "Ollama", "ollama.exe")] : []),
          ...(programFiles ? [path.join(programFiles, "Ollama", "ollama.exe")] : []),
        ]
      : [];
  for (const candidate of candidates) {
    try {
      if (!(await stat(candidate)).isFile()) continue;
      await access(candidate, constants.X_OK);
      return candidate;
    } catch { /* Continue with the next system installation path. */ }
  }
  return null;
}

async function portAvailable() {
  try {
    const response = await fetch(origin + "/api/version", { redirect: "manual", signal: AbortSignal.timeout(1500) });
    await response.body?.cancel();
    return false;
  } catch (error) {
    return error?.cause?.code === "ECONNREFUSED";
  }
}

function runtimeEnvironment(models) {
  const environment = {};
  for (const key of ["APPDATA", "HOME", "LOCALAPPDATA", "PATH", "SystemRoot", "TEMP", "TMP", "USERPROFILE", "WINDIR", "XDG_RUNTIME_DIR"]) {
    if (process.env[key] !== undefined) environment[key] = process.env[key];
  }
  return { ...environment, OLLAMA_HOST: "127.0.0.1:11434", OLLAMA_MODELS: models,
    OLLAMA_NO_CLOUD: "1", OLLAMA_MAX_LOADED_MODELS: "1", OLLAMA_NUM_PARALLEL: "1" };
}

export function createDesktopRuntime(profile, { verifyLocal, findExecutable = findInstalledOllama,
  probePort = portAvailable, spawnChild = spawn }) {
  let child;
  let starting;
  let stopping = false;
  async function stopChild() {
    const running = child;
    if (!running || running.exitCode !== null || running.signalCode !== null) return;
    const closed = once(running, "exit").catch(() => undefined);
    running.kill();
    await Promise.race([closed, delay(1200, undefined, { ref: false })]);
    if (running.exitCode === null && running.signalCode === null) running.kill("SIGKILL");
  }
  async function startInstalled() {
    if (!(await probePort())) return "already-running";
    const executable = await findExecutable();
    if (!executable) return "not-installed";
    if (stopping) return "failed";
    const models = path.join(profile, "models");
    await mkdir(models, { recursive: true, mode: 0o700 });
    if (stopping) return "failed";
    const running = spawnChild(executable, ["serve"], {
      shell: false, stdio: "ignore", windowsHide: true, env: runtimeEnvironment(models),
    });
    child = running;
    const failure = () => { if (child === running) child = undefined; };
    running.once("error", failure);
    running.once("exit", failure);
    const deadline = AbortSignal.timeout(8000);
    while (child === running && !stopping && !deadline.aborted) {
      try {
        await verifyLocal(deadline);
        if (child === running && !stopping) return "started";
      } catch {
        await delay(250);
      }
    }
    await stopChild();
    return "failed";
  }
  return {
    async inspect() {
      try {
        await verifyLocal(AbortSignal.timeout(1500));
        return { state: "ready", installed: true };
      } catch {
        const portFree = await probePort();
        const installed = Boolean(await findExecutable());
        if (!portFree) return { state: "cloud-enabled", installed };
        return { state: installed ? "stopped" : "not-installed", installed };
      }
    },
    start() {
      if (starting) return starting;
      if (stopping) return Promise.resolve("failed");
      starting = startInstalled().catch(() => "failed").finally(() => { starting = undefined; });
      return starting;
    },
    async stop() {
      stopping = true;
      await starting;
      await stopChild();
    },
  };
}
