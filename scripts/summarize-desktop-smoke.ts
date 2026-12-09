// Offline only: node --import tsx scripts/summarize-desktop-smoke.ts linux-deb-x64 capture1 capture2 capture3 capture4 capture5
// Each capture contains desktop-candidate.json and its target-specific smoke-*.json as in the merged CI artifact.
import { lstat, open, realpath } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { z } from "zod";
import { desktopReleaseSchema } from "./desktop-artifacts";

const targets = {
  "linux-deb-x64": { platform: "linux", report: "smoke-linux-deb.json", name: (v: string) => `unilens-desktop_${v}_amd64.deb` },
  "linux-appimage-x64": { platform: "linux", report: "smoke-linux-appimage.json", name: (v: string) => `UniLens-${v}.AppImage` },
  "windows-nsis-x64": { platform: "win32", report: "smoke-windows-nsis.json", name: (v: string) => `UniLens-${v}-windows-x64-setup.exe` },
} as const; // Windows portable currently has no launch report.
const runtimeVersion = z.string().regex(/^\d+\.\d+\.\d+$/);
const metric = z.int().positive();
const smoke = z.strictObject({
  platform: z.enum(["linux", "win32"]), electron: runtimeVersion, node: runtimeVersion,
  startupMs: metric, pdfMs: metric, workingSetKiB: metric, sandboxDisabled: z.literal(false),
  mockDownload: z.boolean(), defaultOffScreensVerified: z.literal(true).optional(),
});

async function readJson(file: string, seen?: Set<string>) {
  const stat = await lstat(file, { bigint: true });
  if (!stat.isFile() || stat.size < 1n || stat.size > 65536n) throw new Error("Expected a bounded JSON report or manifest");
  if (seen) {
    const key = stat.ino ? `${stat.dev}:${stat.ino}` : await realpath(file);
    if (seen.has(key)) throw new Error("Repeated smoke report file");
    seen.add(key);
  }
  const handle = await open(file, "r");
  try {
    const buffer = Buffer.alloc(Number(stat.size));
    let offset = 0;
    while (offset < buffer.length) {
      const { bytesRead } = await handle.read(buffer, offset, buffer.length - offset, offset);
      if (!bytesRead) throw new Error("Truncated JSON input");
      offset += bytesRead;
    }
    if ((await handle.stat({ bigint: true })).size !== stat.size) throw new Error("JSON input changed");
    return JSON.parse(buffer.toString("utf8").replace(/^\uFEFF/, "")) as unknown;
  } finally { await handle.close(); }
}

export async function summarizeDesktopSmoke(targetName: string, dirs: readonly string[]) {
  if (!Object.hasOwn(targets, targetName)) throw new Error("Unsupported packaged smoke target");
  if (dirs.length !== 5) throw new Error("Exactly five captures required; one report remains a single sample");
  const target = targets[targetName as keyof typeof targets], seen = new Set<string>();
  const samples = [];
  for (const dir of dirs) {
    const manifest = desktopReleaseSchema.parse(await readJson(path.join(dir, "desktop-candidate.json")));
    const assets = manifest.artifacts.filter(a => a.target === targetName);
    if (assets.length !== 1 || assets[0].filename !== target.name(manifest.version)) throw new Error("Invalid target manifest entry");
    const s = smoke.parse(await readJson(path.join(dir, target.report), seen));
    if (s.platform !== target.platform) throw new Error("Smoke platform mismatch");
    const context = { target: targetName, version: manifest.version, commit: manifest.commit,
      artifact: assets[0], platform: s.platform, electron: s.electron, node: s.node, sandboxDisabled: s.sandboxDisabled,
      mockDownload: s.mockDownload, defaultOffScreensVerified: s.defaultOffScreensVerified ?? null };
    samples.push({ context, startup: s.startupMs, pdf: s.pdfMs, memory: s.workingSetKiB });
  }
  const { context } = samples[0];
  if (samples.some(s => JSON.stringify(s.context) !== JSON.stringify(context))) throw new Error("Mixed candidate or smoke configuration");
  const measure = (value: number, limit: number) => ({ value, limit, met: value <= limit });
  const median = (values: number[]) => values.sort((a, b) => a - b)[2];
  const metrics = {
    medianStartupMs: measure(median(samples.map(s => s.startup)), 3000),
    medianFixturePdfMs: measure(median(samples.map(s => s.pdf)), 3000),
    maxInitialAggregateWorkingSetKiB: measure(Math.max(...samples.map(s => s.memory)), 650 * 1024),
  };
  return { sampleCount: 5, context, metrics, componentBudgetsMet: Object.values(metrics).every(m => m.met),
    scope: "Five supplied single-sample packaged smoke reports. Manifest association only; independent cold launches, artifact provenance, workload capacity and physical-machine acceptance are not verified." };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try { console.log(JSON.stringify(await summarizeDesktopSmoke(process.argv[2], process.argv.slice(3)), null, 2)); }
  catch { console.error("Expected one supported target and five consistent candidate capture directories."); process.exitCode = 1; }
}
