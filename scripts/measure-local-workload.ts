import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import {
  closeSync,
  mkdtempSync,
  openSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:net";
import os from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const root = path.resolve(import.meta.dirname, "..");
const wrangler = path.join(root, "node_modules/wrangler/bin/wrangler.js");
const loopback = "127.0.0.1";
const eventsPerCalendar = 226;
const samples = 8;

async function availablePort() {
  const listener = createServer();
  listener.listen(0, loopback);
  await once(listener, "listening");
  const address = listener.address();
  assert(address && typeof address === "object");
  listener.close();
  await once(listener, "close");
  return address.port;
}

function processTree(pid: number): number[] {
  const children = readFileSync(
    `/proc/${pid}/task/${pid}/children`,
    "utf8",
  ).trim();
  return [pid, ...children.split(/\s+/).filter(Boolean).map(Number).flatMap(processTree)];
}

function cpuTicks(pid: number) {
  const stat = readFileSync(`/proc/${pid}/stat`, "utf8");
  // The parenthesized process name precedes field 3. User/system ticks are fields 14/15.
  const fields = stat.slice(stat.lastIndexOf(")") + 1).trim().split(/\s+/);
  return Number(fields[11]) + Number(fields[12]);
}

function calendar(number: number) {
  const events = Array.from({ length: eventsPerCalendar }, (_, index) =>
    [
      "BEGIN:VEVENT",
      `UID:sample-${number}-${index}@example.test`,
      "DTSTAMP:20261015T120000Z",
      "DTSTART:20261020T140000Z",
      "DTEND:20261020T150000Z",
      `SUMMARY:Synthetic coursework ${index}`,
      "END:VEVENT",
    ].join("\r\n"),
  );
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//UniLens//Workload fixture//EN",
    ...events,
    "END:VCALENDAR",
    "",
  ].join("\r\n");
}

async function main() {
  assert.equal(process.platform, "linux", "CPU sampling uses Linux /proc");
  const ticksPerSecond = Number(
    execFileSync("getconf", ["CLK_TCK"], { encoding: "utf8" }),
  );
  assert(ticksPerSecond > 0);
  const origin = `http://${loopback}:${await availablePort()}`;
  const port = new URL(origin).port;
  const scratch = mkdtempSync(path.join(os.tmpdir(), "unilens-workload-"));
  const variables = path.join(scratch, "benchmark.env");
  const persistence = path.join(scratch, "state");
  const logFile = path.join(scratch, "runtime.log");
  const log = openSync(logFile, "w", 0o600);
  const env = {
    ...process.env,
    CLOUDFLARE_CF_FETCH_ENABLED: "false",
    WRANGLER_SEND_METRICS: "false",
    XDG_CONFIG_HOME: path.join(scratch, "xdg"),
  };
  let server: ReturnType<typeof spawn> | undefined;
  try {
    writeFileSync(
      variables,
      ["SESSION_SECRET", "FEED_SECRET"]
        .map((key) => `${key}=${randomUUID()}${randomUUID()}`)
        .join("\n") + "\n",
      { mode: 0o600, flag: "wx" },
    );
    execFileSync(
      process.execPath,
      [
        wrangler, "d1", "migrations", "apply", "gobbler", "--local",
        "--persist-to", persistence,
      ],
      { cwd: root, env, stdio: ["ignore", log, log], timeout: 60_000 },
    );
    server = spawn(
      process.execPath,
      [
        wrangler, "dev", "--local", "--ip", loopback, "--port", port,
        "--persist-to", persistence, "--env-file", variables,
        "--var", `APP_ORIGIN:${origin}`, "--var", "REGISTRATION_OPEN:true",
      ],
      { cwd: root, env, detached: true, stdio: ["ignore", log, log] },
    );
    await once(server, "spawn");
    const pid = server.pid!;
    let runtimePids: number[] | undefined;
    for (let attempt = 0; attempt < 120; attempt++) {
      assert.equal(server.exitCode, null, "Scratch runtime exited during startup");
      if (readFileSync(logFile, "utf8").includes(`Ready on ${origin}`)) {
        runtimePids = processTree(pid);
        break;
      }
      await delay(250);
    }
    assert(
      runtimePids?.some(
        (id) => readFileSync(`/proc/${id}/comm`, "utf8").trim() === "workerd",
      ),
      "Scratch workerd failed to start",
    );
    const processTicks = () => runtimePids!.reduce((sum, id) => sum + cpuTicks(id), 0);

    let cookie = "";
    async function request(route: string, data?: object) {
      const response = await fetch(origin + "/api/" + route, {
        method: data ? "POST" : "GET",
        headers: {
          Origin: origin,
          "Content-Type": "application/json",
          ...(cookie ? { Cookie: cookie } : {}),
        },
        body: data ? JSON.stringify(data) : undefined,
        signal: AbortSignal.timeout(10_000),
      });
      assert(response.ok, `${route} returned ${response.status}`);
      return response;
    }

    const credentials = {
      email: "workload@example.test",
      password: randomUUID(),
    };
    const registered = await request("auth/register", credentials);
    cookie = registered.headers.get("set-cookie")?.split(";")[0] ?? "";
    assert(cookie.startsWith("session="), "Synthetic session was not set");
    await registered.arrayBuffer();
    const calendars = Array.from({ length: samples }, (_, index) => ({
      name: `Synthetic calendar ${index + 1}`,
      text: calendar(index + 1),
    }));

    async function measure(name: string, run: (index: number) => Promise<void>) {
      const before = processTicks();
      const walls: number[] = [];
      for (let index = 0; index < samples; index++) {
        const start = performance.now();
        await run(index);
        walls.push(performance.now() - start);
      }
      const cpuMs = (processTicks() - before) * 1000 / ticksPerSecond;
      walls.sort((a, b) => a - b);
      const midpoint = samples / 2;
      return {
        operation: name,
        samples,
        mean_process_cpu_ms: Number((cpuMs / samples).toFixed(1)),
        median_wall_ms: Number(((walls[midpoint - 1] + walls[midpoint]) / 2).toFixed(1)),
        max_wall_ms: Number(walls.at(-1)!.toFixed(1)),
      };
    }
    const report = [
      await measure("password sign-in", async () => {
        const response = await request("auth/login", credentials);
        assert(response.headers.get("set-cookie")?.startsWith("session="));
        await response.arrayBuffer();
      }),
      await measure("initial 226-event import", async (index) => {
        const result = await (await request("import", calendars[index])).json();
        assert.deepEqual(result, { imported: eventsPerCalendar, changed: eventsPerCalendar });
      }),
      await measure("unchanged 226-event reimport", async (index) => {
        const result = await (await request("import", calendars[index])).json();
        assert.deepEqual(result, { imported: eventsPerCalendar, changed: 0 });
      }),
    ];
    const workspace = await (await request("data")).json() as {
      items: { id: string }[];
      sources: unknown[];
    };
    assert.equal(workspace.sources.length, samples);
    assert.equal(workspace.items.length, samples * eventsPerCalendar);
    assert.equal(new Set(workspace.items.map(({ id }) => id)).size, workspace.items.length);
    console.table(report);
  } catch (error) {
    console.error(`Local workload check stopped: ${(error as Error).message}`);
    process.exitCode = 1;
  } finally {
    if (server?.pid && server.exitCode === null && server.signalCode === null) {
      const exited = once(server, "exit");
      try {
        process.kill(-server.pid, "SIGTERM");
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ESRCH") throw error;
      }
      await exited;
    }
    closeSync(log);
    rmSync(scratch, { recursive: true, force: true });
  }
}

await main();
