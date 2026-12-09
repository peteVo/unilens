import { createHash, randomUUID } from "node:crypto";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { expect, test } from "vitest";
import { app } from "../apps/api/index";
import { openD1Database } from "../apps/desktop/d1-adapter.mjs";
import { desktopDatabaseName, importLegacyWorkspace } from "../apps/desktop/legacy-storage";
import { createManagedFileStore, databaseSizeOrZero, desktopFilesDirName } from "../apps/desktop/managed-files";
import { createBackup, verifyBackup } from "../scripts/backup";
import type { Snapshot } from "../packages/core";
import type { StudyCard, StudyHistory, StudyReviewResult, StudyWorkspace } from "../packages/core/study";

const migrationsDir = path.resolve("migrations");
const secrets = { SESSION_SECRET: "synthetic-session-only-".repeat(2), FEED_SECRET: "synthetic-feed-only-".repeat(2) };
const origin = "http://127.0.0.1:8787"; // in-process Hono requests only; no socket
const digest = (buf: Uint8Array) => createHash("sha256").update(buf).digest("hex");

function workspace(dir: string) {
  const file = path.join(dir, desktopDatabaseName);
  const db = openD1Database(file, { migrationsDir });
  const files = createManagedFileStore(path.join(dir, desktopFilesDirName), {
    maxTotalBytes: 8 * 1024**2, getDatabaseBytes: () => databaseSizeOrZero(file),
  });
  const env = { ...secrets, DB: db as unknown as D1Database, LIBRARY_FILES: files, APP_ORIGIN: origin,
    ASSETS: { fetch: () => { throw Error("No external or static resources expected"); } } as unknown as Fetcher };
  const call = (cookie: string, route: string, body?: unknown) => app.request(origin + "/api" + route, {
    method: body === undefined ? "GET" : "POST", headers: { Cookie: cookie, Origin: origin, "Content-Type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  }, env);
  return { db, files, file, call };
}

// This is card archiving + full native recovery, not a semester-level archive API.
test("retains two terms' colliding titles, dated records, cited originals and review history when a card is archived and the workspace restored", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "unilens-two-terms-"));
  const source = path.join(root, "source"), restored = path.join(root, "restored");
  let w = workspace(source), cookie = "";
  const json = async <T>(route: string, body?: unknown): Promise<T> => {
    const response = await w.call(cookie, route, body);
    expect(response.ok, route + ": " + response.status).toBe(true);
    return response.json() as Promise<T>;
  };
  const terms = [
    { course: "winter", code: "WS26", title: "Methods", deadline: "2026-10-20T14:00:00.000Z",
      file: "exercise.pdf", pages: 1, quote: "Abgabe bis zum 20.10.2026 um 16:00 Uhr." },
    { course: "summer", code: "SS27", title: "Methods", deadline: "2027-05-04T14:00:00.000Z",
      file: "translation-export.pdf", pages: 3, quote: "Synthetic formula and diagram" },
  ];
  try {
    const auth = await w.call("", "/auth/register", { email: "terms@example.test", password: "synthetic-coursework-password" });
    expect(auth.ok).toBe(true);
    cookie = auth.headers.get("set-cookie")!.split(";")[0];
    const user = (await w.db.prepare("SELECT id FROM users WHERE email=?").bind("terms@example.test").first<{ id: string }>())!.id;
    const cards: StudyCard[] = [];
    const originals: string[] = [];
    for (const t of terms) {
      const doc = "document-" + t.course, revision = "revision-" + t.course;
      const pdf = await readFile(path.join("tests/fixtures", t.file)), hash = digest(pdf);
      originals.push(hash); await w.files.put(hash, pdf);
      await w.db.batch([
        w.db.prepare("INSERT INTO courses(id,user_id,name,code,color) VALUES (?,?,?,?,'sage')").bind(t.course,user,t.title,t.code),
        w.db.prepare("INSERT INTO items(id,user_id,course_id,title,kind,starts_at,status,verification) VALUES (?,?,?,'Problem set','assignment',?,'open','confirmed')")
          .bind("task-"+t.course,user,t.course,t.deadline),
        w.db.prepare("INSERT INTO library_documents(id,user_id,course_id,name,created_at) VALUES (?,?,?,'Notes',?)").bind(doc,user,t.course,t.deadline),
        w.db.prepare("INSERT INTO library_revisions(id,document_id,user_id,course_id,name,sha256,byte_length,page_count,created_at,state) VALUES (?,?,?,?,'Notes',?,?,?,?,'ready')")
          .bind(revision,doc,user,t.course,hash,pdf.length,t.pages,t.deadline),
        w.db.prepare("INSERT INTO library_revision_text(revision_id,pages,partial) VALUES (?,?,?)")
          .bind(revision,JSON.stringify([{ page: 1, text: t.quote }]),Number(t.pages>1)),
      ]);
      cards.push(await json<StudyCard>("/study/cards", { course_id: t.course,
        source: { document_id: doc, revision_id: revision, page: 1, saved_index: null, name: "Notes", quote: t.quote },
        content: { kind: "flashcard", topic: "Methods", prompt: "What do these notes say?", answer: t.quote } }));
    }
    const [old, current] = cards;
    const review = await json<StudyReviewResult>(`/study/cards/${old.id}/reviews`, {
      id: randomUUID(), expected_version: old.version, response: { kind: "flashcard", outcome: "remembered" } });
    const archive = (card: StudyCard, archived: boolean) => json<StudyCard>(`/study/cards/${card.id}/archive`,
      { expected_version: card.version, archived });
    const archived = await archive(review.card, true);
    expect(archived.archived).toBe(true);
    async function checkTerms(oldCard: StudyCard) {
      const records = await json<Snapshot>("/data"); // Same account snapshot as Settings → Export my records.
      expect(records.courses).toHaveLength(2); expect(records.items).toHaveLength(2);
      for (const [i,t] of terms.entries()) {
        expect(records.courses).toContainEqual(expect.objectContaining({ id:t.course, name:t.title, code:t.code }));
        expect(records.items).toContainEqual(expect.objectContaining({ id:"task-"+t.course, course_id:t.course, title:"Problem set", starts_at:t.deadline }));
        const card = i === 0 ? oldCard : current;
        const { cards: visible } = await json<StudyWorkspace>("/study?course_id="+t.course);
        expect(visible).toEqual([card]); // Archive never transfers evidence to the other same-named course.
        expect(card.source).toMatchObject({ name:"Notes", revision_id:"revision-"+t.course, quote:t.quote, page:1 });
        const part = await w.call(cookie, `/library/revisions/${card.source.revision_id}/parts/0`);
        expect(part.status).toBe(200);
        expect(digest(new Uint8Array(await part.arrayBuffer()))).toBe(originals[i]);
        const tsv = await w.call(cookie, "/study/anki/export?course_id="+t.course);
        expect(tsv.status).toBe(200);
        expect((await tsv.text()).includes("What do these notes say?")).toBe(!card.archived);
      }
      expect((await json<StudyHistory>(`/study/cards/${old.id}/reviews`)).reviews).toEqual([review.review]);
      expect((await json<StudyHistory>(`/study/cards/${current.id}/reviews`)).reviews).toEqual([]);
    }
    await checkTerms(archived);
    const copies = path.join(root, "backups");
    await createBackup(w.file, copies, secrets, new Date("2027-06-01T10:00:00Z"), { managedFilesDir: path.join(source, desktopFilesDirName) });
    const backup = path.join(copies, (await readdir(copies))[0]), manifest = await verifyBackup(backup);
    expect(Object.keys(manifest.managed_files!).sort()).toEqual([...originals].sort());
    await importLegacyWorkspace(backup, restored, { migrationsDir });
    w.db.close(); w = workspace(restored);
    await checkTerms(archived);
    const reactivated = await archive(archived, false);
    expect(reactivated.archived).toBe(false);
    w.db.close(); w = workspace(restored);
    await checkTerms(reactivated); // Explicit restore, then database restart.
    w.db.close(); w = workspace(source);
    await checkTerms(archived); // Unarchive in the restored copy never touched the source or backup.
    expect(await verifyBackup(backup)).toEqual(manifest);

    // The account JSON is a records merge, deliberately not a study/library backup.
    const exported = await json<Snapshot>("/data");
    w.db.close(); w = workspace(path.join(root, "records-only"));
    const fresh = await w.call("", "/auth/register", { email: "merge@example.test", password: "synthetic-records-password" });
    expect(fresh.ok).toBe(true);
    cookie = fresh.headers.get("set-cookie")!.split(";")[0];
    const merge = await json<{added: {courses: number; items: number}}>("/restore", exported);
    expect(merge.added).toMatchObject({ courses: 2, items: 2 });
    const merged = await json<Snapshot>("/data");
    for (const t of terms) {
      const owned = merged.courses.find(c => c.code === t.code)!;
      expect(owned.id).not.toBe(t.course); // Account-local IDs are deliberately remapped.
      expect(merged.items).toContainEqual(expect.objectContaining({ course_id: owned.id, starts_at: t.deadline, title: "Problem set" }));
      expect((await json<StudyWorkspace>("/study?course_id="+owned.id)).cards).toEqual([]);
      expect((await w.call(cookie, "/library/revisions/revision-"+t.course+"/parts/0")).status).toBe(404);
    }
    expect((await w.call(cookie, `/study/cards/${old.id}/reviews`)).status).toBe(404);
  } finally { w.db.close(); await rm(root,{ recursive:true, force:true }); }
});
