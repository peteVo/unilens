import { test, expect, vi } from "vitest";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { createHash } from "node:crypto";
import {
  connectMaterialFolder,
  syncMaterialFolder,
  readLocalPdf,
} from "../scripts/material-folders";
import {
  createMappedPdfCache,
  fingerprintMappedPdf,
  readMappedPdf,
} from "../scripts/mapped-pdf";
import { PdfPendingError } from "../scripts/pdf-reader";
import { availableMaterial } from "../packages/core/materials";

test("local folder sync preserves module ownership, deduplicates renames, replaces revisions and excludes missing/unreadable files", async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "gobbler-folder-"));
  const sqlite = new DatabaseSync(":memory:");
  try {
    for (const migration of (await fs.readdir("migrations"))
      .filter((f) => f.endsWith(".sql"))
      .sort())
      sqlite.exec(await fs.readFile("migrations/" + migration, "utf8"));
    sqlite.exec(
      "INSERT INTO users (id,email,password_hash,salt,created_at) VALUES ('u','one@test.invalid','hash','salt','now'),('other','other@test.invalid','hash','salt','now'); INSERT INTO courses(id,user_id,name,code,color) VALUES ('c','u','Networks','NET','sage'),('other-course','other','Private','P','sage')",
    );
    const db = {
      prepare(sql: string) {
        let args: any[] = [];
        const statement = {
          bind(...v: any[]) {
            args = v;
            return statement;
          },
          async first() {
            return sqlite.prepare(sql).get(...args) ?? null;
          },
          async all() {
            return { results: sqlite.prepare(sql).all(...args) };
          },
          async run() {
            return {
              meta: {
                changes: Number(sqlite.prepare(sql).run(...args).changes),
              },
            };
          },
        };
        return statement;
      },
    } as unknown as D1Database;
    await expect(
      connectMaterialFolder(db, "u", "other-course", directory),
    ).rejects.toThrow("Course not found");
    const folder = await connectMaterialFolder(db, "u", "c", directory);
    expect(
      (await connectMaterialFolder(db, "u", "c", directory)).source_id,
    ).toBe(folder.source_id);
    const future = Date.now() + 60000;
    let reads = 0;
    const read = async (data: Buffer) => {
      reads++;
      if (data.toString() === "bad") throw Error("Malformed");
      return [{ page: 1, text: data.toString() }];
    };
    const first =
      "Abgabe bis zum 22.10.2026 um 14:00. TCP uses acknowledgements.";
    await fs.writeFile(path.join(directory, "sheet.pdf"), first);
    await syncMaterialFolder(db, "other", folder, read, future);
    expect(
      sqlite.prepare("SELECT COUNT(*) n FROM material_files").get()?.n,
    ).toBe(0);
    await syncMaterialFolder(db, "u", folder, read, future);
    expect(reads).toBe(1);
    const original = sqlite.prepare("SELECT * FROM materials").get()!;
    expect(JSON.parse(String(original.candidates))).toHaveLength(1);
    await syncMaterialFolder(db, "u", folder, read, future);
    expect(reads).toBe(1);
    await fs.rename(
      path.join(directory, "sheet.pdf"),
      path.join(directory, "renamed.pdf"),
    );
    await syncMaterialFolder(db, "u", folder, read, future);
    expect(sqlite.prepare("SELECT COUNT(*) n FROM materials").get()?.n).toBe(1);
    expect(
      sqlite
        .prepare(
          "SELECT state FROM material_files WHERE relative_path='sheet.pdf'",
        )
        .get()?.state,
    ).toBe("missing");
    await fs.writeFile(path.join(directory, "renamed.pdf"), "bad");
    await syncMaterialFolder(db, "u", folder, read, future);
    expect(
      sqlite
        .prepare("SELECT COUNT(*) n FROM materials WHERE " + availableMaterial)
        .get()?.n,
    ).toBe(0);
    await fs.writeFile(
      path.join(directory, "multi.pdf"),
      "A multi-part local PDF",
    );
    const batchRead = async () =>
      Array.from({ length: 201 }, (_, i) => ({
        page: i + 1,
        text: "Course material page " + (i + 1),
        ocr: true,
      }));
    const initial = await syncMaterialFolder(
      db,
      "u",
      folder,
      async () => {
        throw new PdfPendingError(10, 201);
      },
      future + 700000,
    );
    expect(initial?.pending).toBe(true);
    expect(
      sqlite
        .prepare(
          "SELECT issue,pages_done FROM material_files WHERE relative_path='multi.pdf'",
        )
        .get(),
    ).toMatchObject({ issue: "indexing", pages_done: 10 });
    await fs.writeFile(
      path.join(directory, "a-new.pdf"),
      "A new text PDF before a paused batch",
    );
    await syncMaterialFolder(
      db,
      "u",
      folder,
      async () => [{ page: 1, text: "New readable text" }],
      future + 700000,
    );
    expect(
      sqlite
        .prepare(
          "SELECT pages_done FROM material_files WHERE relative_path='multi.pdf'",
        )
        .get()?.pages_done,
    ).toBe(10);
    await fs.unlink(path.join(directory, "a-new.pdf"));
    // Failed files retry on their cooldown; subsequent passes eventually reach the resumed PDF.
    for (let pass = 0; pass < 6; pass++)
      await syncMaterialFolder(db, "u", folder, batchRead, future + 700000);
    const linked = sqlite
      .prepare(
        "SELECT material_ids FROM material_files WHERE relative_path='multi.pdf'",
      )
      .get()!;
    expect(JSON.parse(String(linked.material_ids))).toHaveLength(2);
    const available = sqlite
      .prepare("SELECT id FROM materials WHERE " + availableMaterial)
      .all();
    expect(available.length).toBeGreaterThanOrEqual(2);
    await fs.unlink(path.join(directory, "multi.pdf"));
    await syncMaterialFolder(db, "u", folder, batchRead, future + 700000);
    expect(
      sqlite
        .prepare(
          "SELECT state FROM material_files WHERE relative_path='multi.pdf'",
        )
        .get()?.state,
    ).toBe("missing");
    expect(sqlite.prepare("SELECT pages FROM materials").get()?.pages).toBe(
      original.pages,
    );
    await fs.writeFile(
      path.join(directory, "renamed.pdf"),
      "A revised PDF with a new explanation of TCP.",
    );
    await syncMaterialFolder(db, "u", folder, read, future);
    expect(
      sqlite
        .prepare("SELECT COUNT(*) n FROM materials WHERE " + availableMaterial)
        .get()?.n,
    ).toBe(1);
    expect(
      sqlite
        .prepare("SELECT id FROM materials WHERE " + availableMaterial)
        .get()?.id,
    ).not.toBe(original.id);
    await fs.unlink(path.join(directory, "renamed.pdf"));
    await syncMaterialFolder(db, "u", folder, read, future);
    expect(
      sqlite
        .prepare("SELECT COUNT(*) n FROM materials WHERE " + availableMaterial)
        .get()?.n,
    ).toBe(0);
    const nested = path.join(directory, "..Prüfung Việt Nam");
    const nestedPdf = path.join(nested, "Übung.pdf");
    const nestedRelative = path.relative(directory, nestedPdf);
    await fs.mkdir(nested);
    await fs.writeFile(nestedPdf, "Original synthetic PDF");
    const cancelled = new AbortController();
    const nestedState = sqlite.prepare("SELECT state, issue FROM material_files WHERE relative_path=?");
    await expect(syncMaterialFolder(db, "u", folder, async () => {
      cancelled.abort();
      return [{ page: 1, text: "Stopped before committing" }];
    }, future, cancelled.signal)).rejects.toMatchObject({ name: "AbortError" });
    expect(nestedState.get(nestedRelative)).toBeUndefined();
    const before = await fs.stat(nestedPdf);
    let parsedContent = "";
    await syncMaterialFolder(db, "u", folder, async (bytes) => {
      parsedContent = bytes.toString();
      const replacement = path.join(nested, "download.tmp");
      await fs.writeFile(replacement, "Replaced synthetic PDF");
      await fs.utimes(replacement, before.atime, before.mtime);
      await fs.rename(replacement, nestedPdf);
      return [{ page: 1, text: parsedContent }];
    }, future);
    expect(parsedContent).toBe("Original synthetic PDF");
    expect(nestedState.get(nestedRelative)).toMatchObject({ state: "unreadable", issue: "unreadable" });
    await syncMaterialFolder(db, "u", folder, read, future + 700000);
    expect(nestedState.get(nestedRelative)).toMatchObject({ state: "available" });
    await fs.unlink(nestedPdf);

    for (const name of ["a.pdf", "b.pdf", "c.pdf"])
      await fs.writeFile(path.join(directory, name), "bad");
    await fs.writeFile(
      path.join(directory, "z.pdf"),
      "A valid document after three malformed downloads.",
    );
    for (let pass = 0; pass < 4; pass++)
      await syncMaterialFolder(db, "u", folder, read, future);
    expect(
      sqlite
        .prepare("SELECT state FROM material_files WHERE relative_path='z.pdf'")
        .get()?.state,
    ).toBe("available");
    await syncMaterialFolder(
      db,
      "u",
      { ...folder, path: path.join(directory, "not-present") },
      read,
      future,
    );
    expect(
      sqlite
        .prepare("SELECT COUNT(*) n FROM materials WHERE " + availableMaterial)
        .get()?.n,
    ).toBe(0);
    // A source disconnected in Gobbler must not be silently recreated by saved runner config.
    sqlite.prepare("DELETE FROM sources WHERE id=?").run(folder.source_id);
    await syncMaterialFolder(db, "u", folder, read, future);
    expect(sqlite.prepare("SELECT COUNT(*) n FROM sources").get()?.n).toBe(0);
  } finally {
    sqlite.close();
    if (
      !path
        .resolve(directory)
        .startsWith(path.resolve(os.tmpdir()) + path.sep + "gobbler-folder-")
    )
      throw new Error("Unexpected test directory");
    await fs.rm(directory, { recursive: true, force: true });
  }
});

test("the isolated PDF reader extracts page evidence and rejects broken PDFs", async () => {
  const pages = await readLocalPdf(
    await fs.readFile("tests/fixtures/exercise.pdf"),
  );
  expect(pages[0].page).toBe(1);
  expect(pages[0].text.trim().length).toBeGreaterThan(10);
  await expect(readLocalPdf(Buffer.from("not a PDF"))).rejects.toThrow();
}, 45000);

test("mapped PDF fingerprint cache reuses settled hashes, invalidates same-size changes and enforces LRU bounds", async () => {
  const scratch = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "gobbler-cache-")));
  const root = path.join(scratch, "Course");
  const outside = path.join(scratch, "Outside.pdf");
  // Only the caller's clock is controlled. Files, permissions, stat identities,
  // opened handles and hashes stay real, even on a heavily scheduled runner.
  const clock = vi.spyOn(Date, "now");
  async function fileAge(file: string, ageMs: number) {
    const { mtimeNs, ctimeNs } = await fs.stat(file, { bigint: true });
    clock.mockReturnValue(Math.ceil(Number(mtimeNs > ctimeNs ? mtimeNs : ctimeNs) / 1e6) + ageMs);
  }
  const sha = (data: Buffer | string) => createHash("sha256").update(data).digest("hex");
  try {
    await fs.mkdir(root);
    await fs.writeFile(outside, "Outside secret PDF");
    const aPath = path.join(root, "a.pdf");
    const bPath = path.join(root, "b.pdf");
    const cPath = path.join(root, "c.pdf");
    const aV1 = "Synthetic PDF revision A-001";
    const aV2 = "Synthetic PDF revision A-002";
    const aV3 = "Synthetic PDF revision A-003";
    expect(aV1.length).toBe(aV2.length);
    expect(aV1.length).toBe(aV3.length);
    await fs.writeFile(aPath, aV1);
    // Millisecond-exact baseline: restoring a Date later must not inadvertently
    // change mtime and make the ctime/identity tests pass for the wrong reason.
    const fixedMtime = new Date("2001-01-01T00:00:00Z");
    await fs.utimes(aPath, fixedMtime, fixedMtime);
    await fs.writeFile(bPath, "Synthetic PDF B");
    await fs.writeFile(cPath, "Synthetic PDF C");

    const cache = createMappedPdfCache(2);
    const future = Date.now() + 60_000;

    // Freshly written files stay uncached during the real-time settling window.
    await fileAge(aPath, 0);
    const immediate = await fingerprintMappedPdf(root, "a.pdf", { settledBefore: future, cache });
    expect(immediate).toEqual({ sha256: sha(aV1), cached: false });
    expect(cache.size).toBe(0);

    await fileAge(aPath, 65);

    // Once settled, first pass populates cache and second pass hits without rehashing.
    const first = await fingerprintMappedPdf(root, "a.pdf", { settledBefore: future, cache });
    expect(first).toEqual({ sha256: sha(aV1), cached: false });
    expect(cache.size).toBe(1);
    const second = await fingerprintMappedPdf(root, "a.pdf", { settledBefore: future, cache });
    expect(second).toEqual({ sha256: sha(aV1), cached: true });
    expect(cache.hits).toBe(1);

    // Same-size in-place overwrite with restored mtime invalidates the cached hash via ctime.
    const before = await fs.stat(aPath);
    await fs.writeFile(aPath, aV2);
    await fs.utimes(aPath, before.atime, before.mtime);
    expect((await fs.stat(aPath)).mtimeMs).toBe(before.mtimeMs);
    await fileAge(aPath, 0);
    const overwritten = await fingerprintMappedPdf(root, "a.pdf", { settledBefore: future, cache });
    expect(overwritten).toEqual({ sha256: sha(aV2), cached: false });
    expect(cache.size).toBe(0);

    await fileAge(aPath, 65);
    expect(await fingerprintMappedPdf(root, "a.pdf", { settledBefore: future, cache }))
      .toEqual({ sha256: sha(aV2), cached: false });
    expect(await fingerprintMappedPdf(root, "a.pdf", { settledBefore: future, cache }))
      .toEqual({ sha256: sha(aV2), cached: true });

    // Same-size atomic replacement with restored mtime invalidates via inode/ctime change.
    const beforeReplace = await fs.stat(aPath);
    const tmp = path.join(root, "a.tmp");
    await fs.writeFile(tmp, aV3);
    await fs.utimes(tmp, beforeReplace.atime, beforeReplace.mtime);
    await fs.rename(tmp, aPath);
    expect((await fs.stat(aPath)).mtimeMs).toBe(beforeReplace.mtimeMs);
    const replaced = await fingerprintMappedPdf(root, "a.pdf", { settledBefore: future, cache });
    expect(replaced).toEqual({ sha256: sha(aV3), cached: false });

    await fileAge(aPath, 65);
    await fingerprintMappedPdf(root, "a.pdf", { settledBefore: future, cache });
    await fingerprintMappedPdf(root, "b.pdf", { settledBefore: future, cache });
    expect(cache.size).toBe(2);
    // Touch a.pdf so b.pdf becomes the least recently used entry.
    expect((await fingerprintMappedPdf(root, "a.pdf", { settledBefore: future, cache }))?.cached).toBe(true);
    await fingerprintMappedPdf(root, "c.pdf", { settledBefore: future, cache });
    expect(cache.size).toBe(2);
    expect(cache.evictions).toBe(1);
    expect((await fingerprintMappedPdf(root, "a.pdf", { settledBefore: future, cache }))?.cached).toBe(true);
    expect((await fingerprintMappedPdf(root, "b.pdf", { settledBefore: future, cache }))?.cached).toBe(false);

    // Keep c.pdf actively resident before testing deletion, symlink swap, and chmod invalidation.
    await fingerprintMappedPdf(root, "c.pdf", { settledBefore: future, cache });
    expect((await fingerprintMappedPdf(root, "c.pdf", { settledBefore: future, cache }))?.cached).toBe(true);
    expect(cache.size).toBe(2);
    await fs.unlink(cPath);
    await expect(fingerprintMappedPdf(root, "c.pdf", { settledBefore: future, cache })).rejects.toThrow();
    expect(cache.size).toBe(1);
    await fs.writeFile(cPath, "Synthetic PDF C recreated");
    expect((await fingerprintMappedPdf(root, "c.pdf", { settledBefore: future, cache }))?.cached).toBe(false);
    await fileAge(cPath, 65);
    await fingerprintMappedPdf(root, "c.pdf", { settledBefore: future, cache });
    expect((await fingerprintMappedPdf(root, "c.pdf", { settledBefore: future, cache }))?.cached).toBe(true);
    expect(cache.size).toBe(2);
    if (process.platform !== "win32") {
      await fs.chmod(cPath, 0o600);
      expect((await fingerprintMappedPdf(root, "c.pdf", { settledBefore: future, cache }))?.cached).toBe(false);
      await fileAge(cPath, 65);
      await fingerprintMappedPdf(root, "c.pdf", { settledBefore: future, cache });
      expect((await fingerprintMappedPdf(root, "c.pdf", { settledBefore: future, cache }))?.cached).toBe(true);
      await fs.unlink(cPath);
      await fs.symlink(outside, cPath);
      await expect(fingerprintMappedPdf(root, "c.pdf", { settledBefore: future, cache })).rejects.toThrow("PDF changed");
      expect(cache.size).toBe(1);
      await fs.unlink(cPath);
    } else {
      await fs.unlink(cPath);
    }

    // Backdated mtime with unsettled ctime must not populate the cache.
    const oldTime = new Date(Date.now() - 30_000);
    await fs.utimes(bPath, oldTime, oldTime);
    await fileAge(bPath, 65); // The explicit cutoff (not the 50 ms guard) must reject this ctime.
    const unsettledCtime = await fingerprintMappedPdf(root, "b.pdf", { settledBefore: Date.now() - 10_000, cache });
    expect(unsettledCtime?.cached).toBe(false);
    const disabledCache = createMappedPdfCache(0);
    expect((await fingerprintMappedPdf(root, "a.pdf", { settledBefore: future, cache: disabledCache }))?.cached).toBe(false);
    expect(disabledCache.size).toBe(0);

    // readMappedPdf populates cache for settled reads and still reads fresh bytes on change.
    const exactCache = createMappedPdfCache(4);
    const exact = await readMappedPdf(root, "a.pdf", { settledBefore: future, cache: exactCache });
    expect(exact?.bytes.toString()).toBe(aV3);
    expect(exact?.sha256).toBe(sha(aV3));
    expect((await fingerprintMappedPdf(root, "a.pdf", { settledBefore: future, cache: exactCache }))?.cached).toBe(true);
    const aborted = new AbortController();
    aborted.abort();
    await expect(fingerprintMappedPdf(root, "a.pdf", { settledBefore: future, signal: aborted.signal, cache: exactCache }))
      .rejects.toMatchObject({ name: "AbortError" });
    // Sibling prefix must not be touched by prunePrefix.
    const siblingRoot = path.join(scratch, "Course-2");
    await fs.mkdir(siblingRoot);
    await fs.writeFile(path.join(siblingRoot, "s.pdf"), "Sibling PDF");
    await fileAge(path.join(siblingRoot, "s.pdf"), 65);
    await fingerprintMappedPdf(siblingRoot, "s.pdf", { settledBefore: future, cache: exactCache });
    exactCache.prunePrefix(root, new Set());
    expect((await fingerprintMappedPdf(siblingRoot, "s.pdf", { settledBefore: future, cache: exactCache }))?.cached).toBe(true);

    // Sync integration: stable corpus hits cache on repeat pass and prunes deleted entries.
    const sqlite = new DatabaseSync(":memory:");
    try {
      for (const migration of (await fs.readdir("migrations"))
        .filter((f) => f.endsWith(".sql"))
        .sort())
        sqlite.exec(await fs.readFile("migrations/" + migration, "utf8"));
      sqlite.exec(
        "INSERT INTO users (id,email,password_hash,salt,created_at) VALUES ('u','cache@test.invalid','hash','salt','now'); INSERT INTO courses(id,user_id,name,code,color) VALUES ('c','u','Systems','SYS','sage')",
      );
      const db = {
        prepare(sql: string) {
          let args: unknown[] = [];
          const statement = {
            bind(...v: unknown[]) {
              args = v;
              return statement;
            },
            async first() {
              return sqlite.prepare(sql).get(...(args as never[])) ?? null;
            },
            async all() {
              return { results: sqlite.prepare(sql).all(...(args as never[])) };
            },
            async run() {
              return {
                meta: {
                  changes: Number(sqlite.prepare(sql).run(...(args as never[])).changes),
                },
              };
            },
          };
          return statement;
        },
      } as unknown as D1Database;
      const folder = await connectMaterialFolder(db, "u", "c", root);
      const syncCache = createMappedPdfCache(16);
      const readStub = async (data: Buffer) => [{ page: 1, text: data.toString() }];
      await syncMaterialFolder(db, "u", folder, readStub, future, undefined, syncCache);
      await syncMaterialFolder(db, "u", folder, readStub, future, undefined, syncCache);
      const hitsBefore = syncCache.hits;
      await syncMaterialFolder(db, "u", folder, readStub, future, undefined, syncCache);
      expect(syncCache.hits).toBe(hitsBefore + 2);
      expect(syncCache.size).toBe(2);
      await fs.unlink(bPath);
      await syncMaterialFolder(db, "u", folder, readStub, future, undefined, syncCache);
      expect(syncCache.size).toBe(1);
    } finally {
      sqlite.close();
    }
  } finally {
    clock.mockRestore();
    await fs.rm(scratch, { recursive: true, force: true });
  }
});
