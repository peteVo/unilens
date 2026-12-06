import { test, expect, vi, afterEach } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { execFile, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  readLocalPdf,
  readLocalOcr,
  PdfPendingError,
  splitMaterialPages,
} from "../scripts/pdf-reader";
import { selectPassages, materialInput } from "../packages/core/materials";
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const hasNativeRenderer =
  process.platform === "win32" ||
  (process.platform === "linux" &&
    spawnSync("prlimit", ["--", "pdftoppm", "-v"], { stdio: "ignore" })
      .status === 0);

function extractionCache(data: Buffer) {
  return (
    ".wrangler/local/pdf-cache/" +
    createHash("sha256").update("gobbler-pdf-v2:").update(data).digest("hex") +
    ".json"
  );
}

test.skipIf(process.platform !== "win32")(
  "native PDF renderer accepts a Unicode file path over JSON stdin",
  async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "gobbler-render-"));
    try {
      const folder = path.join(root, "Prüfung Việt Nam");
      await fs.mkdir(folder);
      const file = path.join(folder, "Übungprüfung.pdf");
      await fs.copyFile("tests/fixtures/scanned.pdf", file);
      const script = await fs.readFile("scripts/windows-pdf-render.ps1", "utf8");
      const stdout = await new Promise<string>((resolve, reject) => {
        const child = execFile(
          "powershell.exe",
          ["-NoProfile", "-NonInteractive", "-Command", script],
          { cwd: process.cwd(), timeout: 30000, windowsHide: true },
          (error, output) =>
            error
              ? reject(new Error("Native PDF rendering failed"))
              : resolve(output),
        );
        child.stdin?.on("error", () => {});
        child.stdin?.end(JSON.stringify({ path: file, pages: [1] }));
      });
      const images = JSON.parse(stdout) as { page: number; image: string }[];
      expect(images).toHaveLength(1);
      expect(images[0].page).toBe(1);
      expect(
        Buffer.from(images[0].image, "base64").subarray(1, 4).toString(),
      ).toBe("PNG");
    } finally {
      const tempRoot = path.resolve(os.tmpdir()) + path.sep;
      const target = path.resolve(root);
      if (!target.startsWith(tempRoot))
        throw new Error("Invalid temporary path");
      await fs.rm(target, { recursive: true, force: true });
    }
  },
  30000,
);

test("PDF extraction resumes at the next original page and bounded parts retain OCR provenance", async () => {
  const data = await fs.readFile("tests/fixtures/batched.pdf");
  const file = extractionCache(data);
  await fs.rm(file, { force: true });
  try {
    await expect(readLocalPdf(data)).rejects.toMatchObject({
      done: 10,
      total: 11,
    });
    const pages = await readLocalPdf(data);
    expect(pages.map((p) => p.page)).toEqual(
      Array.from({ length: 11 }, (_, i) => i + 1),
    );
    expect(await readLocalPdf(data)).toEqual(pages);
    const noOcr = vi.fn(() => {
      throw new Error("A genuinely blank page must not call OCR");
    });
    vi.stubGlobal("fetch", noOcr);
    const blank = await readLocalPdf(
      await fs.readFile("tests/fixtures/blank-page.pdf"),
    );
    expect(blank).toHaveLength(2);
    expect(blank[1]).toMatchObject({ page: 2, text: "" });
    expect(noOcr).not.toHaveBeenCalled();
    const original = Array.from({ length: 201 }, (_, i) => ({
      page: i + 1,
      text: "Lecture text " + i,
      ...(i === 200 ? { ocr: true } : {}),
    }));
    const parts = splitMaterialPages(original);
    expect(parts.map((p) => p.length)).toEqual([200, 1]);
    expect(parts[1][0]).toEqual({
      page: 201,
      text: "Lecture text 200",
      ocr: true,
    });
    expect(
      materialInput.safeParse({
        course_id: "c",
        name: "Part 2",
        source_url: "",
        pages: parts[1],
      }).success,
    ).toBe(true);
    const passages = selectPassages(
      [
        {
          id: "m",
          course_id: "c",
          name: "Part 2",
          source_url: "",
          created_at: "now",
          pages: parts[1],
        },
      ],
      "Lecture",
    );
    expect(passages[0]).toMatchObject({ page: 201, ocr: true });
    expect(() =>
      splitMaterialPages([{ page: 1, text: "x".repeat(500001) }]),
    ).toThrow();
  } finally {
    await fs.rm(file, { force: true });
  }
}, 30000);

test.skipIf(!hasNativeRenderer)(
  "local OCR renders a scan, uses only loopback inference and rejects truncated output",
  async () => {
    const data = await fs.readFile("tests/fixtures/scanned.pdf");
    let complete = true;
    let fallback = false;
    const provider = vi.fn(async (url: string, init: RequestInit) => {
      if (url === "http://127.0.0.1:11434/api/status") {
        expect(init.redirect).toBe("manual");
        expect(init.body).toBeUndefined();
        return Response.json({ cloud: { disabled: true } });
      }
      expect(url).toBe("http://127.0.0.1:11434/api/generate");
      expect(init.redirect).toBe("error");
      const body = JSON.parse(String(init.body));
      expect(body.model).toBe("glm-ocr:latest");
      expect(body.prompt).toBe("Text Recognition:");
      expect(body.images).toHaveLength(1);
      const png = Buffer.from(body.images[0], "base64");
      expect(png.subarray(1, 4).toString()).toBe("PNG");
      expect(
        Math.max(png.readUInt32BE(16), png.readUInt32BE(20)),
      ).toBeLessThanOrEqual(1600);
      return Response.json({
        done: true,
        done_reason:
          complete || (fallback && body.options.repeat_penalty === 1.2)
            ? "stop"
            : "length",
        response: "Gobbler OCR test\nLocal document processing.",
      });
    });
    vi.stubGlobal("fetch", provider);
    const cache = extractionCache(data);
    await fs.rm(cache, { force: true });
    try {
      expect(await readLocalPdf(data)).toEqual([
        {
          page: 1,
          ocr: true,
          text: "Gobbler OCR test\nLocal document processing.",
        },
      ]);
      expect(provider.mock.calls.map(([url]) => url)).toEqual([
        "http://127.0.0.1:11434/api/status",
        "http://127.0.0.1:11434/api/generate",
      ]);
    } finally {
      await fs.rm(cache, { force: true });
    }
    const cancelled = new AbortController();
    let daemonCancelled = false;
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      if (url === "http://127.0.0.1:11434/api/status") return provider(url, init);
      cancelled.abort();
      daemonCancelled = init.signal?.aborted === true;
      init.signal?.throwIfAborted();
      throw new Error("Cancellation did not reach OCR");
    });
    await expect(readLocalOcr(data, [1], cancelled.signal)).rejects.toMatchObject({ name: "AbortError" });
    expect(daemonCancelled).toBe(true);
    vi.stubGlobal("fetch", provider);
    complete = false;
    fallback = true;
    const before = provider.mock.calls.length;
    expect((await readLocalOcr(data, [1]))[0].text).toContain(
      "Gobbler OCR test",
    );
    expect(provider.mock.calls.slice(before).map(([url]) => url)).toEqual([
      "http://127.0.0.1:11434/api/status",
      "http://127.0.0.1:11434/api/generate",
      "http://127.0.0.1:11434/api/status",
      "http://127.0.0.1:11434/api/generate",
    ]);
    fallback = false;
    await expect(readLocalOcr(data, [1])).rejects.toMatchObject({
      issue: "ocr_incomplete",
    });
    const beforeInvalid = provider.mock.calls.length;
    await expect(
      readLocalOcr(Buffer.from("malformed PDF"), [1]),
    ).rejects.toMatchObject({ issue: "unreadable" });
    await expect(readLocalOcr(data, [1, 2, 3])).rejects.toMatchObject({
      issue: "limits",
    });
    expect(provider.mock.calls.length).toBe(beforeInvalid);
  },
  30000,
);

test.skipIf(!hasNativeRenderer)(
  "folder OCR sends no image when Ollama reports cloud features enabled",
  async () => {
    const data = await fs.readFile("tests/fixtures/scanned.pdf");
    const provider = vi.fn(async (_url: string, _init: RequestInit) =>
      Response.json({ cloud: { disabled: false } }),
    );
    vi.stubGlobal("fetch", provider);
    await expect(readLocalOcr(data, [1])).rejects.toMatchObject({
      issue: "ocr_unavailable",
    });
    expect(provider).toHaveBeenCalledExactlyOnceWith(
      "http://127.0.0.1:11434/api/status",
      { redirect: "manual", signal: expect.any(AbortSignal) },
    );
  },
  30000,
);

test.skipIf(process.platform === "win32")(
  "missing or unsupported native rendering reports a local OCR requirement",
  async () => {
    vi.stubEnv("PATH", "");
    const provider = vi.fn();
    vi.stubGlobal("fetch", provider);
    await expect(readLocalOcr(Buffer.from("scan"), [1])).rejects.toMatchObject({
      issue: "renderer_unavailable",
    });
    expect(provider).not.toHaveBeenCalled();
  },
);

test.skipIf(process.platform !== "linux" || !hasNativeRenderer)(
  "missing Poppler is reported when the Linux resource limiter is installed",
  async () => {
    let limiter: string | undefined;
    for (const dir of (process.env.PATH ?? "").split(path.delimiter)) {
      const candidate = path.resolve(dir, "prlimit");
      try {
        await fs.access(candidate, fs.constants.X_OK);
        limiter = candidate;
        break;
      } catch {
        // Continue through the original executable search path.
      }
    }
    if (!limiter) throw new Error("Cannot locate the Linux resource limiter");
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), "unilens-ocr-path-"));
    try {
      await fs.symlink(limiter, path.join(directory, "prlimit"));
      vi.stubEnv("PATH", directory);
      const provider = vi.fn();
      vi.stubGlobal("fetch", provider);
      const data = await fs.readFile("tests/fixtures/scanned.pdf");
      await expect(readLocalOcr(data, [1])).rejects.toMatchObject({
        issue: "renderer_unavailable",
      });
      expect(provider).not.toHaveBeenCalled();
    } finally {
      await fs.rm(directory, { recursive: true, force: true });
    }
  },
);
