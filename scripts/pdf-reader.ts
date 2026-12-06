import fs from "node:fs/promises";
import path from "node:path";
import { Buffer } from "node:buffer";
import { execFile } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { materialInput } from "../packages/core/materials";
import type { DocumentPage } from "../packages/core/deadlines";
import { localOllamaOrigin, requireLocalOllama } from "../packages/core/local-ollama";

const root = path.resolve(import.meta.dirname, "..");
const cacheRoot = path.join(root, ".wrangler/local/pdf-cache");
const maxPdfBytes = 50_000_000;
const maxOcrImageBytes = 8_000_000;
const maxOcrImageSide = 1600;
const linuxRendererMemoryBytes = 512 * 1024 * 1024;
const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const pageInput = materialInput.shape.pages.element;
const batchInput = z.object({
  total: z.number().int().min(1).max(2000),
  pages: z
    .array(pageInput.extend({ ocr_needed: z.boolean().optional() }))
    .min(1)
    .max(10),
});
const cacheInput = z
  .object({
    total: z.number().int().min(1).max(2000),
    pages: z.array(pageInput).max(2000),
  })
  .refine(
    (v) =>
      v.pages.length <= v.total &&
      v.pages.every((p, i) => p.page === i + 1) &&
      v.pages.reduce((n, p) => n + p.text.length, 0) <= 2_000_000,
  );

export class PdfPendingError extends Error {
  constructor(
    public done: number,
    public total: number,
  ) {
    super("PDF indexing is continuing");
  }
}
export class PdfReadError extends Error {
  constructor(
    public issue:
      | "unreadable"
      | "ocr_unavailable"
      | "renderer_unavailable"
      | "ocr_incomplete"
      | "limits"
      | "timeout"
      | "library_full",
  ) {
    super("Local PDF processing: " + issue);
  }
}
function run(
  command: string,
  args: string[],
  input: Buffer | string | undefined,
  { maxBuffer = 3_000_000, signal }: { maxBuffer?: number; signal?: AbortSignal } = {},
) {
  signal?.throwIfAborted();
  return new Promise<Uint8Array>((resolve, reject) => {
    const child = execFile(
      command,
      args,
      {
        cwd: root,
        timeout: 30000,
        maxBuffer,
        encoding: "buffer",
        windowsHide: true,
        killSignal: "SIGKILL",
        signal,
      },
      (error, stdout) => {
        if (signal?.aborted) {
          reject(signal.reason);
          return;
        }
        if (!error) {
          resolve(stdout);
          return;
        }
        let issue: PdfReadError["issue"] = "unreadable";
        if (error.killed) issue = "timeout";
        if (error.code === "ERR_CHILD_PROCESS_STDIO_MAXBUFFER")
          issue = "limits";
        if (
          command !== process.execPath &&
          (error.code === "ENOENT" ||
            (command === "prlimit" && error.code === 127))
        )
          issue = "renderer_unavailable";
        reject(new PdfReadError(issue));
      },
    );
    child.stdin?.on("error", () => {});
    child.stdin?.end(input);
  });
}

async function renderPages(data: Buffer, pages: number[], signal?: AbortSignal) {
  signal?.throwIfAborted();
  if (process.platform !== "win32" && process.platform !== "linux")
    throw new PdfReadError("renderer_unavailable");
  if (
    data.length > maxPdfBytes ||
    pages.length < 1 ||
    pages.length > 2 ||
    pages.some((page) => !Number.isInteger(page) || page < 1 || page > 2000)
  )
    throw new PdfReadError("limits");
  await fs.mkdir(cacheRoot, { recursive: true, mode: 0o700 });
  const directory = await fs.mkdtemp(path.join(cacheRoot, "ocr-"));
  try {
    const file = path.join(directory, "input.pdf");
    await fs.writeFile(file, data, { mode: 0o600, signal });
    if (process.platform === "linux") {
      const images: { page: number; image: string }[] = [];
      for (const page of pages) {
        const output = await run(
          "prlimit",
          [
            "--as=" + linuxRendererMemoryBytes,
            "--",
            "pdftoppm",
            "-f",
            String(page),
            "-l",
            String(page),
            "-singlefile",
            "-scale-to",
            String(maxOcrImageSide),
            "-png",
            file,
          ],
          undefined,
          { maxBuffer: maxOcrImageBytes, signal },
        );
        const png = Buffer.from(output.buffer, output.byteOffset, output.byteLength);
        if (png.length < 24 || !png.subarray(0, 8).equals(pngSignature))
          throw new PdfReadError("unreadable");
        const width = png.readUInt32BE(16);
        const height = png.readUInt32BE(20);
        if (!width || !height || Math.max(width, height) > maxOcrImageSide)
          throw new PdfReadError("limits");
        images.push({ page, image: png.toString("base64") });
      }
      return images;
    }
    const script = await fs.readFile(
      path.join(root, "scripts/windows-pdf-render.ps1"),
      { encoding: "utf8", signal },
    );
    const stdout = await run(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-Command", script],
      JSON.stringify({ path: file, pages }),
      { maxBuffer: 24_000_000, signal },
    );
    const images = z
      .array(
        z.object({
          page: z.number().int(),
          image: z.string().min(1).max(11_000_000),
        }),
      )
      .max(2)
      .parse(JSON.parse(new TextDecoder().decode(stdout)));
    if (
      images.length !== pages.length ||
      images.some((p, i) => p.page !== pages[i])
    )
      throw new PdfReadError("unreadable");
    return images;
  } finally {
    // Only this call's generated directory is removed; original PDFs are never altered.
    if (!directory.startsWith(cacheRoot + path.sep))
      throw new Error("Unexpected OCR directory");
    await fs.rm(directory, { recursive: true, force: true, maxRetries: 3 });
  }
}

export async function readLocalOcr(data: Buffer, pages: number[], signal?: AbortSignal) {
  const images = await renderPages(data, pages, signal);
  const result: DocumentPage[] = [];
  for (const image of images) {
    // Handwritten pages can loop at the default setting; retry once without accepting partial text.
    for (const penalty of [1.1, 1.2]) {
      let response: Response;
      try {
        await requireLocalOllama(signal);
        const timeout = AbortSignal.timeout(120000);
        response = await fetch(localOllamaOrigin + "/api/generate", {
          method: "POST",
          redirect: "error",
          signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            model: "glm-ocr:latest",
            prompt: "Text Recognition:",
            images: [image.image],
            stream: false,
            keep_alive: 0,
            options: {
              temperature: 0,
              num_ctx: 8192,
              num_predict: 6000,
              repeat_penalty: penalty,
            },
          }),
        });
      } catch {
        signal?.throwIfAborted();
        throw new PdfReadError("ocr_unavailable");
      }
      if (!response.ok) throw new PdfReadError("ocr_unavailable");
      const output = z
        .object({
          done: z.literal(true),
          done_reason: z.string().optional(),
          response: z.string().max(500000),
        })
        .parse(await response.json());
      if (output.done_reason === "length") {
        if (penalty === 1.1) continue;
        throw new PdfReadError("ocr_incomplete");
      }
      result.push({ page: image.page, text: output.response, ocr: true });
      break;
    }
  }
  signal?.throwIfAborted();
  return result;
}

export async function readLocalPdf(data: Buffer, signal?: AbortSignal): Promise<DocumentPage[]> {
  signal?.throwIfAborted();
  if (data.length > maxPdfBytes) throw new PdfReadError("limits");
  await fs.mkdir(cacheRoot, { recursive: true, mode: 0o700 });
  const key = createHash("sha256")
    .update("gobbler-pdf-v2:")
    .update(data)
    .digest("hex");
  const file = path.join(cacheRoot, key + ".json");
  let cached: z.infer<typeof cacheInput> | undefined;
  try {
    if ((await fs.stat(file)).size <= 6_000_000)
      cached = cacheInput.parse(JSON.parse(await fs.readFile(file, { encoding: "utf8", signal })));
  } catch {
    /* Rebuild absent or damaged extraction cache from the original PDF. */
  }
  signal?.throwIfAborted();
  if (!cached || cached.pages.length < cached.total) {
    const start = (cached?.pages.length ?? 0) + 1;
    const stdout = await run(
      process.execPath,
      [
        "--max-old-space-size=256",
        "--import",
        "tsx",
        path.join(root, "scripts/material-pdf.ts"),
        String(start),
      ],
      data,
      { signal },
    );
    const batch = batchInput.parse(JSON.parse(new TextDecoder().decode(stdout)));
    if (
      batch.pages.some((p, i) => p.page !== start + i) ||
      start + batch.pages.length - 1 > batch.total ||
      (cached && cached.total !== batch.total)
    )
      throw new PdfReadError("unreadable");
    const empty = batch.pages.filter((p) => p.ocr_needed).map((p) => p.page!);
    if (empty.length > 2)
      batch.pages = batch.pages.filter((p) => p.page! < empty[2]);
    const blank = empty.slice(0, 2);
    if (blank.length) {
      const ocr = await readLocalOcr(data, blank, signal);
      batch.pages = batch.pages.map(
        (p) => ocr.find((o) => o.page === p.page) ?? p,
      );
    }
    cached = {
      total: batch.total,
      pages: [
        ...(cached?.pages ?? []),
        ...batch.pages.map(({ ocr_needed, ...p }) => p),
      ],
    };
    if (!cacheInput.safeParse(cached).success) throw new PdfReadError("limits");
    const temporary = `${file}.${randomUUID()}.tmp`;
    try {
      await fs.writeFile(temporary, JSON.stringify(cached), { mode: 0o600, flag: "wx", signal });
      signal?.throwIfAborted();
      await fs.rename(temporary, file);
    } finally {
      await fs.rm(temporary, { force: true });
    }
    // Derived cache is disposable and bounded; backups retain imported text and page evidence.
    const entries = await Promise.all(
      (await fs.readdir(cacheRoot))
        .filter((n) => /^[a-f0-9]{64}\.json$/.test(n))
        .map(async (n) => ({
          name: n,
          mtime: (await fs.stat(path.join(cacheRoot, n))).mtimeMs,
        })),
    );
    for (const entry of entries.sort((a, b) => b.mtime - a.mtime).slice(64))
      await fs.unlink(path.join(cacheRoot, entry.name));
  }
  signal?.throwIfAborted();
  if (cached.pages.length < cached.total)
    throw new PdfPendingError(cached.pages.length, cached.total);
  if (!cached.pages.some((p) => p.text.trim()))
    throw new PdfReadError("unreadable");
  return cached.pages;
}

export function splitMaterialPages(pages: DocumentPage[]) {
  const parts: DocumentPage[][] = [];
  let part: DocumentPage[] = [],
    length = 0;
  for (const page of pages) {
    if (page.text.length > 500000) throw new PdfReadError("limits");
    if (
      part.length &&
      (part.length >= 200 || length + page.text.length > 500000)
    ) {
      if (part.some((p) => p.text.trim())) parts.push(part);
      part = [];
      length = 0;
    }
    part.push(page);
    length += page.text.length;
  }
  if (part.some((p) => p.text.trim())) parts.push(part);
  if (!parts.length) throw new PdfReadError("unreadable");
  return parts;
}
