import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { expect, it } from "vitest";
import { summarizeDesktopSmoke } from "../scripts/summarize-desktop-smoke";

it("summarizes five matched local captures, not five copies of one path or a physical acceptance result", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "unilens-smoke-report-"));
  const target = "linux-deb-x64", version = "0.2.0";
  const asset = { target, filename: "unilens-desktop_0.2.0_amd64.deb", bytes: 42, sha256: "a".repeat(64) };
  const manifest = { application: "org.unilens.desktop", version, commit: "b".repeat(40), artifacts: [asset] };
  const sample = { platform: "linux", electron: "45.6.1", node: "24.23.0", sandboxDisabled: false,
    mockDownload: false, defaultOffScreensVerified: true, startupMs: 3000, pdfMs: 750, workingSetKiB: 650 * 1024 };
  const write = (dir: string, filename: string, value: unknown) => writeFile(path.join(dir, filename), JSON.stringify(value));
  const report = "smoke-linux-deb.json", metadata = "desktop-candidate.json";
  try {
    const dirs = [];
    for (const [i, startupMs] of [3000, 900, 8050, 4000, 1000].entries()) {
      const dir = path.join(root, String(i));
      dirs.push(dir);
      await mkdir(dir);
      await write(dir, metadata, manifest);
      await write(dir, report, { ...sample, startupMs, pdfMs: [2000, 2800, 1000, 2900, 700][i],
        workingSetKiB: i === 4 ? sample.workingSetKiB : 12345 });
    }
    const summary = await summarizeDesktopSmoke(target, dirs);
    expect(summary).toMatchObject({ sampleCount: 5, context: { target, commit: manifest.commit, artifact: asset },
      metrics: { medianStartupMs: { value: 3000, limit: 3000, met: true }, medianFixturePdfMs: { value: 2000, met: true },
        maxInitialAggregateWorkingSetKiB: { value: 665600, limit: 665600, met: true } }, componentBudgetsMet: true });
    expect(await summarizeDesktopSmoke(target, [...dirs].reverse())).toEqual(summary);
    await expect(summarizeDesktopSmoke(target, [dirs[0]])).rejects.toThrow(/single sample/);
    await expect(summarizeDesktopSmoke(target, Array(5).fill(dirs[0]))).rejects.toThrow(/Repeated/);
    await expect(summarizeDesktopSmoke("windows-portable-x64", dirs)).rejects.toThrow(/Unsupported/);
    const last = dirs[4];
    await write(last, report, { ...sample, workingSetKiB: 665601 });
    expect((await summarizeDesktopSmoke(target, dirs)).componentBudgetsMet).toBe(false);
    for (const bad of [{ platform: "win32" }, { sandboxDisabled: true }, { startupMs: "300" },
      { commit: "c".repeat(40) }, { workingSetKiB: -1 }, { electron: "45.6.2" }, { mockDownload: true }]) {
      await write(last, report, { ...sample, ...bad });
      await expect(summarizeDesktopSmoke(target, dirs)).rejects.toThrow();
    }
    await write(last, report, sample);
    for (const bad of [{ commit: "c".repeat(40) }, { artifacts: [{ ...asset, sha256: "c".repeat(64) }] },
      { artifacts: [asset, asset] }, { artifacts: [{ ...asset, filename: "not-the-deb" }] }]) {
      await write(last, metadata, { ...manifest, ...bad });
      await expect(summarizeDesktopSmoke(target, dirs)).rejects.toThrow();
    }
  } finally { await rm(root, { recursive: true, force: true }); }
});
