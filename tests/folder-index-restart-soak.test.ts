import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { expect, test } from "vitest";
import { openD1Database } from "../apps/desktop/d1-adapter.mjs";
import { connectMaterialFolder, syncMaterialFolder } from "../scripts/material-folders";
import { createMappedPdfCache } from "../scripts/mapped-pdf";
import { PdfPendingError, PdfReadError } from "../scripts/pdf-reader";

// Real scanner + on-disk database. Inject only the extractor's three outcomes;
// this does not benchmark PDF.js or simulate a machine suspending.
test("mapped PDF retries and pending work converge once without growing across repeated polls and cold database opens", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "unilens-index-restart-"));
  const dir = path.join(root, "mapped"), file = path.join(dir, "course.pdf"), dbFile = path.join(root, "fixture.sqlite");
  const open = () => openD1Database(dbFile, { migrationsDir: path.resolve("migrations") });
  let db = open(), cache = createMappedPdfCache(4);
  const api = () => db as unknown as D1Database;
  function reopen() { db.close(); db = open(); cache = createMappedPdfCache(4); }
  try {
    await mkdir(dir);
    const bytes = await readFile("tests/fixtures/batched.pdf");
    const sha = createHash("sha256").update(bytes).digest("hex");
    await writeFile(file, bytes);
    const stamp = Math.ceil((await stat(file)).mtimeMs) + 60_000; // settled input, no sleeping
    await db.prepare("INSERT INTO users(id,email,password_hash,salt,created_at) VALUES ('u','index@example.test','fixture','fixture','2026-01-01')").run();
    await db.prepare("INSERT INTO courses(id,user_id,name,code,color) VALUES ('c','u','Synthetic course','SYN','sage')").run();
    const folder = await connectMaterialFolder(api(), "u", "c", dir);
    const pages = Array.from({ length: 11 }, (_, i) => ({ page:i+1, text:"Abgabe bis zum 20.10.2026 um 16:00 Uhr." }));
    const attempts: string[] = [];
    async function extract(input: Buffer) {
      attempts.push(createHash("sha256").update(input).digest("hex"));
      if (attempts.length === 1) throw new PdfReadError("timeout");
      if (attempts.length === 2) throw new PdfPendingError(10,11);
      return pages;
    }
    const tick = (now: number, signal?: AbortSignal) => syncMaterialFolder(api(), "u", folder, extract, now, signal, cache);
    const state = () => db.prepare("SELECT state,issue,file_hash,checked_at,pages_done,pages_total,material_ids FROM material_files").first();
    const counts = () => db.prepare(`SELECT (SELECT count(*) FROM sources) AS sources,
      (SELECT count(*) FROM material_files) AS files, (SELECT count(*) FROM materials) AS materials`).first();

    expect(await tick(stamp)).toEqual({ failed:true, pending:false, imported:0 });
    const waiting = await state();
    expect(waiting).toMatchObject({ state:"unreadable", issue:"timeout", file_hash:sha, checked_at:stamp, pages_done:0 });
    // 20 timer/focus-style refresh triggers spanning the entire ten-minute cooldown.
    for (let i=1; i<=20; i++) {
      if (i===7 || i===15) reopen();
      expect((await tick(stamp + Math.floor(599_999*i/20)))?.imported).toBe(0);
    }
    expect(await state()).toEqual(waiting);
    expect(await counts()).toEqual({ sources:1, files:1, materials:0 });
    expect(attempts).toEqual([sha]);

    expect(await tick(stamp + 600_000)).toEqual({ failed:false, pending:true, imported:0 });
    const partial = await state();
    expect(partial).toMatchObject({ issue:"indexing", pages_done:10, pages_total:11, checked_at:stamp+600_000 });
    reopen();
    expect(await state()).toEqual(partial);
    await expect(tick(stamp + 600_001, AbortSignal.abort())).rejects.toThrow();
    expect(await state()).toEqual(partial);
    expect(await counts()).toEqual({ sources:1, files:1, materials:0 });

    const finished = { failed:false, pending:false, imported:1 };
    expect(await tick(stamp + 600_002)).toEqual(finished);
    const material = await db.prepare("SELECT id,pages,candidates FROM materials").first<{id:string; pages:string; candidates:string}>();
    expect(JSON.parse(material!.pages)).toEqual(pages);
    const evidence = JSON.parse(material!.candidates) as { page:number; course_id:string; document_key:string }[];
    expect(evidence.map(e => e.page)).toEqual(pages.map(p => p.page));
    expect(new Set(evidence.map(e => e.document_key)).size).toBe(11);
    expect(evidence.every(e => e.course_id === "c")).toBe(true);
    const linked = await state();
    expect(linked).toMatchObject({ state:"available", issue:"", pages_done:11, pages_total:11,
      file_hash:sha, material_ids:JSON.stringify([material!.id]) });
    // Simulated next 24 hours: many checks and eight restarts. Refresh timestamps may
    // change, but extraction, evidence identity and cardinality must not grow.
    for (let i=1; i<=48; i++) {
      if (i%6===0) {
        reopen();
        expect((await connectMaterialFolder(api(), "u", "c", dir)).source_id).toBe(folder.source_id);
      }
      expect(await tick(stamp + 600_002 + i*30*60_000)).toEqual(finished);
      expect(await counts()).toEqual({ sources:1, files:1, materials:1 });
    }
    expect(await state()).toEqual(linked);
    expect(await db.prepare("SELECT id,pages,candidates FROM materials").first()).toEqual(material);
    expect(attempts).toEqual([sha,sha,sha]);
    expect(await db.prepare("SELECT status,imported_count,last_success FROM sources").first()).toEqual({
      status:"connected", imported_count:1, last_success:new Date(stamp+600_002+24*60*60_000).toISOString(),
    });
  } finally { db.close(); await rm(root,{ recursive:true, force:true }); }
});
