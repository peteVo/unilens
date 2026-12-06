import { createHash } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { SignJWT } from "jose";
import { expect, test, vi } from "vitest";
import { app } from "../apps/api/index";
import type { GroundedProvider } from "../apps/api/grounded-provider";
import { hash } from "../apps/api/security";
import { openD1Database } from "../apps/desktop/d1-adapter.mjs";
import { OllamaCloudStatusError } from "../packages/core/local-ollama";

const migrationsDir = path.resolve("migrations");
const secrets = {
  SESSION_SECRET: "m19-translation-session-secret-".repeat(2),
  FEED_SECRET: "m19-translation-feed-secret-".repeat(2),
};

async function sessionCookie(db: ReturnType<typeof openD1Database>, userId: string, email: string) {
  await db.prepare(
    "INSERT INTO users (id,email,password_hash,salt,created_at) VALUES (?,?,'h','s','2026-12-06')",
  ).bind(userId, email).run();
  const token = await new SignJWT({})
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(userId)
    .setExpirationTime("1h")
    .sign(new TextEncoder().encode(secrets.SESSION_SECRET));
  await db.prepare(
    "INSERT INTO sessions (token_hash,user_id,expires_at) VALUES (?,?,'2099-01-01')",
  ).bind(await hash(token), userId).run();
  return `session=${token}`;
}

test("whole-document batch translation resumes cleanly, applies course glossary, reuses translation memory and preserves formulas/tables/OCR uncertainty", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "unilens-m19-trans-"));
  const dbPath = path.join(root, "unilens.db");
  const db = openD1Database(dbPath, { migrationsDir });
  const submittedPayloads: { units: { id: string; text: string }[]; glossary?: { source_term: string; target_term: string }[] }[] = [];
  const providerMock = vi.fn<GroundedProvider["complete"]>(async (req, signal) => {
    signal?.throwIfAborted();
    const payload = JSON.parse(req.messages[1].content) as {
      units: { id: string; text: string }[];
      glossary?: { source_term: string; target_term: string }[];
    };
    submittedPayloads.push(payload);
    return JSON.stringify({
      units: payload.units.map((u) => ({
        id: u.id,
        text: u.text
          .replace("Eigenwert", "eigenvalue")
          .replace("Vorlesung", "Lecture")
          .replace("Zusammenfassung", "Summary")
          .replace("Tabellenkopf", "Table header")
          .replace("Gescannte Seite", "Scanned page"),
        uncertain: false,
      })),
    });
  });
  const env = {
    ...secrets,
    DB: db as unknown as D1Database,
    LOCAL_AI_MODEL: "fixture-translate",
    TRANSLATION_PROVIDER: { complete: providerMock } as GroundedProvider,
    APP_ORIGIN: "http://127.0.0.1:8787",
    ASSETS: { fetch: async () => new Response("", { status: 404 }) } as unknown as Fetcher,
  };
  const request = (url: string, init: RequestInit = {}) =>
    app.request(`http://127.0.0.1:8787${url}`, {
      ...init,
      headers: { Origin: env.APP_ORIGIN, ...(init.headers as Record<string, string>) },
    }, env);

  try {
    const owner = await sessionCookie(db, "u1", "trans@example.test");
    const other = await sessionCookie(db, "u2", "other@example.test");
    await db.prepare("INSERT INTO courses (id,user_id,name,code,color) VALUES ('c1','u1','Linear Algebra','LA','sage')").run();
    const pdfSha = createHash("sha256").update("m19-doc-fixture").digest("hex");
    await db.prepare(
      "INSERT INTO library_documents (id,user_id,course_id,name,created_at) VALUES ('doc-1','u1','c1','Skript.pdf','2026-12-06')",
    ).run();
    await db.prepare(
      `INSERT INTO library_revisions (id,document_id,user_id,course_id,name,sha256,byte_length,page_count,created_at,state)
       VALUES ('rev-1','doc-1','u1','c1','Skript.pdf',?,2048,4,'2026-12-06','ready')`,
    ).bind(pdfSha).run();
    // Pages 1, 2, 4 have selectable text; Page 3 is an image-only scan (omitted from indexed text).
    await db.prepare(
      "INSERT INTO library_revision_text (revision_id,pages,partial) VALUES ('rev-1',?,0)",
    ).bind(JSON.stringify([
      {
        page: 1,
        text: "Eigenwert Vorlesung 1\n∑ xᵢ = n\n| --- | --- |\nTabellenkopf\nVorlesung 2026",
      },
      {
        page: 2,
        text: "Zusammenfassung 2\nVorlesung 2026",
      },
      {
        page: 4,
        text: "Eigenwert Zusammenfassung 4\nVorlesung 2026",
      },
    ])).run();

    // 1. Glossary CRUD + upsert normalization + tenant isolation.
    const putGlossary = await request("/api/library/revisions/rev-1/translations/glossary", {
      method: "PUT",
      headers: { Cookie: owner, "Content-Type": "application/json" },
      body: JSON.stringify({
        source_language: "de", target_language: "en",
        source_term: "Eigenwert", target_term: "eigenvalue",
      }),
    });
    expect(putGlossary.status).toBe(201);
    const createdEntry = await putGlossary.json() as { id: string };
    // Updating same normalized term updates in-place (200) instead of creating a duplicate.
    const updateGlossary = await request("/api/library/revisions/rev-1/translations/glossary", {
      method: "PUT",
      headers: { Cookie: owner, "Content-Type": "application/json" },
      body: JSON.stringify({
        source_language: "de", target_language: "en",
        source_term: "eigenwert", target_term: "eigenvalue",
      }),
    });
    expect(updateGlossary.status).toBe(200);
    expect((await updateGlossary.json() as { id: string }).id).toBe(createdEntry.id);
    expect((await request("/api/library/revisions/rev-1/translations/glossary?source_language=de&target_language=en", {
      headers: { Cookie: other },
    })).status).toBe(404);

    // 2. First resumable batch (max_pages=2): translates pages 1 and 2, skips scan page 3, leaves page 4 remaining.
    const batch1Res = await request("/api/library/revisions/rev-1/translations/batch", {
      method: "POST",
      headers: { Cookie: owner, "Content-Type": "application/json" },
      body: JSON.stringify({ source_language: "de", target_language: "en", max_pages: 2 }),
    });
    expect(batch1Res.status).toBe(200);
    const batch1 = await batch1Res.json() as {
      completed: number; skipped_ready: number; skipped_unavailable: number;
      failed: number; remaining: number; memory_hits: number;
      pages: { page: number; status: string; text?: string; preserved?: boolean }[];
    };
    expect(batch1).toMatchObject({
      completed: 2, skipped_ready: 0, skipped_unavailable: 1, failed: 0, remaining: 1, memory_hits: 1,
    });
    // Page 1 preserved equation & table divider and received the matching glossary entry.
    expect(submittedPayloads[0].glossary).toEqual([{ source_term: "eigenwert", target_term: "eigenvalue" }]);
    const page1 = batch1.pages.find((p) => p.page === 1)!;
    expect(page1.status).toBe("ready");
    expect(page1.preserved).toBe(true);
    expect(page1.text).toContain("∑ xᵢ = n");
    expect(page1.text).toContain("| --- | --- |");
    expect(page1.text).toContain("eigenvalue Lecture 1");
    // Page 2 reused "Vorlesung 2026" from translation memory -> provider only received "Zusammenfassung 2"!
    expect(submittedPayloads[1].units.map((u) => u.text)).toEqual(["Zusammenfassung 2"]);

    // 3. Second resumable batch skips already-ready pages 1 & 2 and completes page 4 (with TM hit on "Vorlesung 2026").
    const batch2Res = await request("/api/library/revisions/rev-1/translations/batch", {
      method: "POST",
      headers: { Cookie: owner, "Content-Type": "application/json" },
      body: JSON.stringify({ source_language: "de", target_language: "en", max_pages: 4 }),
    });
    expect(batch2Res.status).toBe(200);
    expect(await batch2Res.json()).toMatchObject({
      completed: 1, skipped_ready: 2, skipped_unavailable: 1, failed: 0, remaining: 0, memory_hits: 1,
    });

    // 4. After OCR text becomes available for scan page 3, resuming translates page 3 with ocr/uncertain markers.
    await db.prepare(
      "INSERT INTO library_page_ocr (revision_id,user_id,page,text,partial) VALUES ('rev-1','u1',3,'Gescannte Seite 3',1)",
    ).run();
    const batch3Res = await request("/api/library/revisions/rev-1/translations/batch", {
      method: "POST",
      headers: { Cookie: owner, "Content-Type": "application/json" },
      body: JSON.stringify({ source_language: "de", target_language: "en", max_pages: 4 }),
    });
    expect(batch3Res.status).toBe(200);
    const batch3 = await batch3Res.json() as {
      completed: number; skipped_ready: number;
      pages: { page: number; status: string; ocr?: boolean; uncertain?: boolean; text?: string }[];
    };
    expect(batch3).toMatchObject({ completed: 1, skipped_ready: 3 });
    expect(batch3.pages.find((p) => p.page === 3)).toMatchObject({
      status: "ready", ocr: true, uncertain: true, text: "Scanned page 3",
    });

    // 5. Status manifest reports all 4 pages ready plus persisted glossary & translation memory counts.
    const statusRes = await request(
      "/api/library/revisions/rev-1/translations/status?source_language=de&target_language=en",
      { headers: { Cookie: owner } },
    );
    expect(statusRes.status).toBe(200);
    expect(await statusRes.json()).toMatchObject({
      page_count: 4,
      counts: { ready: 4, untranslated: 0, unavailable: 0, stale: 0, running: 0, failed: 0 },
      glossary_entries: 1,
    });

    // 5b. Updating glossary invalidates matching stale translation_memory rows so updated terms take effect.
    const memBefore = Number(await db.prepare(
      "SELECT COUNT(*) AS n FROM translation_memory WHERE course_id='c1' AND source_text LIKE '%Eigenwert%'",
    ).first("n"));
    expect(memBefore).toBeGreaterThan(0);
    expect((await request("/api/library/revisions/rev-1/translations/glossary", {
      method: "PUT",
      headers: { Cookie: owner, "Content-Type": "application/json" },
      body: JSON.stringify({
        source_language: "de", target_language: "en",
        source_term: "Eigenwert", target_term: "characteristic value",
      }),
    })).status).toBe(200);
    const memAfter = Number(await db.prepare(
      "SELECT COUNT(*) AS n FROM translation_memory WHERE course_id='c1' AND source_text LIKE '%Eigenwert%'",
    ).first("n"));
    expect(memAfter).toBe(0);

    // 5c. Cross-language-pair isolation (de->vi has zero de->en glossary/TM), blocked active lease returns 409,
    // OllamaCloudStatusError returns 503 with lease released, and mid-batch abort leaves no stuck lease.
    const viStatus = await request(
      "/api/library/revisions/rev-1/translations/status?source_language=de&target_language=vi",
      { headers: { Cookie: owner } },
    );
    expect(await viStatus.json()).toMatchObject({ glossary_entries: 0, memory_entries: 0 });

    // Active lease blocks a new batch with 409 instead of spinning on 200.
    await db.prepare(
      `INSERT INTO library_page_translations
        (revision_id,user_id,page,source_language,target_language,source_hash,status,attempt_token,lease_until,source_ocr)
       VALUES ('rev-1','u1',1,'de','vi',?,'running','other-token',?,0)`,
    ).bind("a".repeat(64), Date.now() + 60_000).run();
    const blockedRes = await request("/api/library/revisions/rev-1/translations/batch", {
      method: "POST",
      headers: { Cookie: owner, "Content-Type": "application/json" },
      body: JSON.stringify({ source_language: "de", target_language: "vi", pages: [2] }),
    });
    expect(blockedRes.status).toBe(409);
    await db.prepare("DELETE FROM library_page_translations WHERE source_language='de' AND target_language='vi'").run();

    // OllamaCloudStatusError returns 503 and releases lease cleanly.
    providerMock.mockRejectedValueOnce(new OllamaCloudStatusError());
    const cloudRes = await request("/api/library/revisions/rev-1/translations/batch", {
      method: "POST",
      headers: { Cookie: owner, "Content-Type": "application/json" },
      body: JSON.stringify({ source_language: "de", target_language: "vi", pages: [2] }),
    });
    expect(cloudRes.status).toBe(503);
    expect(await db.prepare(
      "SELECT status,lease_until FROM library_page_translations WHERE revision_id='rev-1' AND page=2 AND target_language='vi'",
    ).first()).toEqual({ status: "failed", lease_until: null });

    // Number alteration falls back to original unit, sets preserved/uncertain, and is excluded from translation_memory.
    providerMock.mockResolvedValueOnce(JSON.stringify({
      units: [
        { id: "1", text: "Tóm tắt 999", uncertain: false },
        { id: "2", text: "Bài giảng 2026", uncertain: false },
      ],
    }));
    const numCheckRes = await request("/api/library/revisions/rev-1/translations/batch", {
      method: "POST",
      headers: { Cookie: owner, "Content-Type": "application/json" },
      body: JSON.stringify({ source_language: "de", target_language: "vi", pages: [2] }),
    });
    expect(numCheckRes.status).toBe(200);
    const numBody = await numCheckRes.json() as { pages: { text?: string; preserved?: boolean; uncertain?: boolean }[] };
    expect(numBody.pages[0]).toMatchObject({ preserved: true, uncertain: true });
    expect(numBody.pages[0].text).toContain("Zusammenfassung 2");
    expect(await db.prepare(
      "SELECT COUNT(*) AS n FROM translation_memory WHERE target_language='vi' AND source_text='Zusammenfassung 2'",
    ).first("n")).toBe(0);

    // Mid-batch AbortSignal cancels cleanly and leaves zero stuck running leases.
    const abort = new AbortController();
    providerMock.mockImplementationOnce(async () => {
      abort.abort();
      throw new DOMException("Aborted", "AbortError");
    });
    const abortedRes = await request("/api/library/revisions/rev-1/translations/batch", {
      method: "POST",
      headers: { Cookie: owner, "Content-Type": "application/json" },
      body: JSON.stringify({ source_language: "de", target_language: "vi", pages: [1, 4], max_pages: 2 }),
      signal: abort.signal,
    });
    expect(abortedRes.status).toBe(200);
    expect(await abortedRes.json()).toMatchObject({ cancelled: true, completed: 0 });
    expect(await db.prepare(
      "SELECT COUNT(*) AS n FROM library_page_translations WHERE status='running'",
    ).first("n")).toBe(0);

    // 6. Deleting glossary entry works and deleting course cascades translation memory.
    expect((await request(`/api/library/revisions/rev-1/translations/glossary/${createdEntry.id}`, {
      method: "DELETE", headers: { Cookie: owner },
    })).status).toBe(200);
    await db.prepare("DELETE FROM courses WHERE id='c1' AND user_id='u1'").run();
    expect(await db.prepare("SELECT COUNT(*) AS n FROM translation_memory").first("n")).toBe(0);
  } finally {
    db.close();
    await rm(root, { recursive: true, force: true });
  }
});
