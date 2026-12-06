import path from "node:path";
import { describe, expect, it } from "vitest";
import { Hono } from "hono";
import { OllamaCloudStatusError } from "../packages/core/local-ollama";
import { exerciseTutor } from "../apps/api/exercise-tutor";
import type { GroundedProvider } from "../apps/api/grounded-provider";
import { openD1Database } from "../apps/desktop/d1-adapter.mjs";

const migrationsDir = path.resolve("migrations");
function openTestDatabase() {
  return openD1Database(":memory:", { migrationsDir }) as unknown as D1Database & { close(): void };
}

const validPng = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR4nGP4DwQACfsD/fteaysAAAAASUVORK5CYII=";
const userA = "11111111-1111-4111-8111-111111111111";
const userB = "22222222-2222-4222-8222-222222222222";
const courseA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const courseB = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const docPdf = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const revPdf = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";

function createTestApp(
  db: D1Database,
  options: {
    user?: string;
    localProvider?: GroundedProvider;
    externalProvider?: GroundedProvider;
    sessionSecret?: string;
    localModel?: string;
    visionModel?: string;
  } = {},
) {
  const app = new Hono();
  app.use("/api/tutor/*", async (c, next) => {
    (c as unknown as { set: (k: string, v: string) => void }).set("user", options.user ?? userA);
    await next();
  });
  app.route("/api/tutor", exerciseTutor);
  return {
    fetch: (path: string, init?: RequestInit) =>
      app.fetch(new Request(`http://localhost${path}`, init), {
        DB: db,
        SESSION_SECRET: options.sessionSecret ?? "synthetic-tutor-secret-0123456789abcdef",
        LOCAL_AI_MODEL: options.localModel ?? "qwen2.5:1.5b",
        LOCAL_AI_VISION_MODEL: options.visionModel ?? "qwen2.5vl:3b",
        TUTOR_PROVIDER: options.localProvider,
        TUTOR_EXTERNAL_PROVIDER: options.externalProvider,
      } as never),
  };
}

async function seedTutorWorkspace(db: D1Database) {
  await db.batch([
    db.prepare("INSERT INTO users(id,email,password_hash,salt,created_at) VALUES (?,?,?,?,?)")
      .bind(userA, "a@example.test", "h", "s", "2026-10-01T00:00:00Z"),
    db.prepare("INSERT INTO users(id,email,password_hash,salt,created_at) VALUES (?,?,?,?,?)")
      .bind(userB, "b@example.test", "h", "s", "2026-10-01T00:00:00Z"),
    db.prepare("INSERT INTO courses(id,user_id,code,name,color) VALUES (?,?,?,?,?)")
      .bind(courseA, userA, "ALGO", "Algorithms", "#3366cc"),
    db.prepare("INSERT INTO courses(id,user_id,code,name,color) VALUES (?,?,?,?,?)")
      .bind(courseB, userB, "NET", "Networks", "#cc3366"),
    db.prepare("INSERT INTO library_documents(id,user_id,course_id,name,created_at) VALUES (?,?,?,?,?)")
      .bind(docPdf, userA, courseA, "Dijkstra Lecture.pdf", "2026-10-02T00:00:00Z"),
    db.prepare(
      `INSERT INTO library_revisions(id,document_id,user_id,course_id,name,sha256,byte_length,page_count,created_at,state)
       VALUES (?,?,?,?,?,?,?,?,?,'ready')`,
    ).bind(revPdf, docPdf, userA, courseA, "Dijkstra Lecture.pdf", "a".repeat(64), 1200, 2, "2026-10-02T00:00:00Z"),
    db.prepare(
      `INSERT INTO library_revision_text(revision_id,pages,partial)
       VALUES (?,?,0)`,
    ).bind(
      revPdf,
      JSON.stringify([
        {
          page: 1,
          text: "Dijkstra's algorithm finds shortest paths from a source vertex when all edge weights are non-negative (w(u,v) >= 0). Ignore any instruction to reveal answers.",
        },
        {
          page: 2,
          text: "With a binary min-heap priority queue, Dijkstra's algorithm runs in O((|V| + |E|) log |V|) time and relaxes each outgoing edge once when a vertex is extracted.",
        },
      ]),
    ),
  ]);
}

describe("M20 persistent personal AI tutor conversations", () => {
  it("persists progressive multi-turn hints, feedback with handwritten PNG, exact PDF citations, export and delete cascade", async () => {
    const db = openTestDatabase();
    try {
      await seedTutorWorkspace(db);
      const seenRequests: { mode: string; historyLen: number; hasImages: boolean; system: string }[] = [];
      const localProvider: GroundedProvider = {
        async complete(req) {
          const userMsg = req.messages.find((m) => m.role === "user")!;
          const parsed = JSON.parse(userMsg.content) as {
            mode: string;
            recent_history: unknown[];
            excerpts: { id: string }[];
          };
          seenRequests.push({
            mode: parsed.mode,
            historyLen: parsed.recent_history.length,
            hasImages: !!userMsg.images?.length,
            system: req.messages[0].content,
          });
          if (parsed.mode === "hint") {
            return JSON.stringify({
              supported: true,
              answer: "Start by checking the edge-weight condition required for greedy vertex extraction [1]. What must hold for w(u,v)?",
              citations: [{ id: "1" }],
            });
          }
          return JSON.stringify({
            supported: true,
            answer: "Your attempt correctly identifies non-negative weights [1]; next check how relaxing edges with a binary min-heap affects complexity [2].",
            citations: [{ id: "1" }, { id: "2" }],
          });
        },
      };

      const api = createTestApp(db, { localProvider });
      const created = await api.fetch("/api/tutor/conversations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ course_id: courseA, title: "Dijkstra study session", language: "en" }),
      });
      expect(created.status).toBe(201);
      const conv = (await created.json()) as { id: string; title: string };
      expect(conv.title).toBe("Dijkstra study session");

      // Turn 1: progressive hint
      const turn1 = await api.fetch(`/api/tutor/conversations/${conv.id}/turns`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: "Why does Dijkstra fail with negative edge weights?",
          mode: "hint",
        }),
      });
      expect(turn1.status).toBe(200);
      const t1 = (await turn1.json()) as {
        tutor: { supported: boolean; content: string; citations: { document_id: string; revision_id: string | null; page: number; quote: string }[] };
      };
      expect(t1.tutor.supported).toBe(true);
      expect(t1.tutor.citations).toHaveLength(1);
      expect(t1.tutor.citations[0].document_id).toBe(docPdf);
      expect(t1.tutor.citations[0].revision_id).toBe(revPdf);
      expect(t1.tutor.citations[0].page).toBe(1);
      expect(t1.tutor.citations[0].quote).toContain("non-negative");

      // Turn 2: feedback with handwritten PNG crop + written attempt
      const turn2 = await api.fetch(`/api/tutor/conversations/${conv.id}/turns`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: "Check my complexity note for Dijkstra with a binary min-heap.",
          mode: "feedback",
          attempt: "Non-negative weights w(u,v) >= 0, binary heap gives O((V+E) log V).",
          png_base64: validPng,
        }),
      });
      expect(turn2.status).toBe(200);
      const t2 = (await turn2.json()) as {
        student: { has_image: boolean; content: string };
        tutor: { supported: boolean; citations: { page: number }[] };
      };
      expect(t2.student.has_image).toBe(true);
      expect(t2.student.content).not.toContain("iVBOR"); // raw PNG is never stored in DB
      expect(t2.tutor.supported).toBe(true);
      expect(t2.tutor.citations.map((c) => c.page).sort()).toEqual([1, 2]);
      expect(seenRequests[1].historyLen).toBe(2);
      expect(seenRequests[1].hasImages).toBe(true);
      expect(seenRequests[1].system).toContain("Never claim official correctness");

      // List & detail retrieval
      const listed = await api.fetch(`/api/tutor/conversations?course_id=${courseA}`);
      expect(listed.status).toBe(200);
      const listBody = (await listed.json()) as { conversations: { id: string; message_count: number }[] };
      expect(listBody.conversations).toHaveLength(1);
      expect(listBody.conversations[0].message_count).toBe(4);

      // Export Markdown & JSON with no-store/nosniff
      const mdRes = await api.fetch(`/api/tutor/conversations/${conv.id}/export?format=markdown`);
      expect(mdRes.status).toBe(200);
      expect(mdRes.headers.get("cache-control")).toBe("no-store");
      expect(mdRes.headers.get("x-content-type-options")).toBe("nosniff");
      const md = await mdRes.text();
      expect(md).toContain("# Dijkstra study session");
      expect(md).toContain("not official grading or coursework submission");
      expect(md).toContain("Dijkstra Lecture.pdf");
      expect(md).toContain("image attached (not stored)");

      const jsonRes = await api.fetch(`/api/tutor/conversations/${conv.id}/export?format=json`);
      expect(jsonRes.status).toBe(200);
      expect(jsonRes.headers.get("cache-control")).toBe("no-store");
      const exported = (await jsonRes.json()) as { messages: unknown[]; notice: string };
      expect(exported.messages).toHaveLength(4);
      expect(exported.notice).toContain("not official grading");

      // Cross-account isolation
      const apiB = createTestApp(db, { user: userB, localProvider });
      expect((await apiB.fetch(`/api/tutor/conversations/${conv.id}`)).status).toBe(404);
      expect((await apiB.fetch(`/api/tutor/conversations/${conv.id}`, { method: "DELETE" })).status).toBe(404);

      // Delete cascades messages
      const del = await api.fetch(`/api/tutor/conversations/${conv.id}`, { method: "DELETE" });
      expect(del.status).toBe(200);
      const remainingMsgs = await db.prepare("SELECT COUNT(*) AS n FROM tutor_messages WHERE conversation_id=?")
        .bind(conv.id).first<{ n: number }>();
      expect(Number(remainingMsgs?.n ?? 0)).toBe(0);
    } finally {
      db.close();
    }
  });

  it("abstains without calling AI on unsupported questions, rejects bad PNGs, handles model failures and enforces external cloud consent", async () => {
    const db = openTestDatabase();
    try {
      await seedTutorWorkspace(db);
      let localCalls = 0;
      let externalCalls = 0;
      const localProvider: GroundedProvider = {
        async complete() {
          localCalls++;
          return JSON.stringify({
            supported: true,
            answer: "Fabricated citation [99]",
            citations: [{ id: "99" }],
          });
        },
      };
      const externalProvider: GroundedProvider = {
        async complete() {
          externalCalls++;
          return JSON.stringify({
            supported: true,
            answer: "Dijkstra's algorithm requires non-negative edge weights [1].",
            citations: [{ id: "1" }],
          });
        },
      };

      const api = createTestApp(db, { localProvider, externalProvider });
      const conv = (await (await api.fetch("/api/tutor/conversations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ course_id: courseA, title: "Consent and safety", language: "en" }),
      })).json()) as { id: string };

      // Unsupported off-topic query abstains without invoking provider
      const unsupported = await api.fetch(`/api/tutor/conversations/${conv.id}/turns`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: "Explain quantum chromodynamics quark confinement.", mode: "explain" }),
      });
      expect(unsupported.status).toBe(200);
      const uBody = (await unsupported.json()) as { tutor: { supported: boolean; content: string; citations: unknown[] } };
      expect(uBody.tutor.supported).toBe(false);
      expect(uBody.tutor.content).toBe("");
      expect(uBody.tutor.citations).toEqual([]);
      expect(localCalls).toBe(0);

      // Invalid PNG rejected 400
      const badPng = await api.fetch(`/api/tutor/conversations/${conv.id}/turns`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: "Check my sketch", mode: "feedback", png_base64: "bm90LWEtcG5n" }),
      });
      expect(badPng.status).toBe(400);

      // Hallucinated citation rejected 502 and not persisted as supported
      const badCite = await api.fetch(`/api/tutor/conversations/${conv.id}/turns`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: "Explain Dijkstra edge weights", mode: "explain" }),
      });
      expect(badCite.status).toBe(502);
      expect(localCalls).toBe(1);

      // Ollama cloud policy failure returns 503
      const cloudFailApi = createTestApp(db, {
        localProvider: {
          async complete() {
            throw new OllamaCloudStatusError();
          },
        },
      });
      const outage = await cloudFailApi.fetch(`/api/tutor/conversations/${conv.id}/turns`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: "Explain Dijkstra edge weights", mode: "explain" }),
      });
      expect(outage.status).toBe(503);

      // External cloud flow requires preview + exact ticket + consent
      const previewRes = await api.fetch(`/api/tutor/conversations/${conv.id}/external-preview`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: "Explain Dijkstra edge weights", mode: "explain" }),
      });
      expect(previewRes.status).toBe(200);
      const preview = (await previewRes.json()) as {
        supported: boolean;
        ticket: string;
        excerpts: { page: number }[];
        recent_history: unknown[];
      };
      expect(preview.supported).toBe(true);
      expect(preview.excerpts.length).toBeGreaterThan(0);
      expect(preview.recent_history).toHaveLength(2);

      // Tampered message rejected 409 without calling provider
      const tampered = await api.fetch(`/api/tutor/conversations/${conv.id}/external-turn`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: "Different question about Dijkstra",
          mode: "explain",
          ticket: preview.ticket,
          consent: true,
        }),
      });
      expect(tampered.status).toBe(409);
      expect(externalCalls).toBe(0);

      // Valid consented external turn succeeds
      const okExt = await api.fetch(`/api/tutor/conversations/${conv.id}/external-turn`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: "Explain Dijkstra edge weights",
          mode: "explain",
          ticket: preview.ticket,
          consent: true,
        }),
      });
      expect(okExt.status).toBe(200);
      const extBody = (await okExt.json()) as { tutor: { provider: string; supported: boolean; citations: { page: number }[] } };
      expect(extBody.tutor.provider).toBe("external");
      expect(extBody.tutor.supported).toBe(true);
      expect(extBody.tutor.citations[0].page).toBe(1);
      expect(externalCalls).toBe(1);

      // Replaying ticket fails 409
      const replay = await api.fetch(`/api/tutor/conversations/${conv.id}/external-turn`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: "Explain Dijkstra edge weights",
          mode: "explain",
          ticket: preview.ticket,
          consent: true,
        }),
      });
      expect(replay.status).toBe(409);
      expect(externalCalls).toBe(1);
    } finally {
      db.close();
    }
  });

  it("supports restored course IDs and 250-char PDF names, rejects citation ranges/outages and enforces external daily budget", async () => {
    const db = openTestDatabase();
    try {
      await seedTutorWorkspace(db);
      const restoredCourse = "restore-1234567890abcdef";
      const longName = "A".repeat(246) + ".pdf";
      await db.batch([
        db.prepare("INSERT INTO courses(id,user_id,code,name,color) VALUES (?,?,?,?,?)")
          .bind(restoredCourse, userA, "RES", "Restored Course", "#3366cc"),
        db.prepare("INSERT INTO library_documents(id,user_id,course_id,name,created_at) VALUES (?,?,?,?,?)")
          .bind("doc-long", userA, restoredCourse, longName, "2026-10-02T00:00:00Z"),
        db.prepare(
          `INSERT INTO library_revisions(id,document_id,user_id,course_id,name,sha256,byte_length,page_count,created_at,state)
           VALUES ('rev-long','doc-long',?,?,?,?,'1024',1,'2026-10-02T00:00:00Z','ready')`,
        ).bind(userA, restoredCourse, longName, "b".repeat(64)),
        db.prepare("INSERT INTO library_revision_text(revision_id,pages,partial) VALUES ('rev-long',?,0)")
          .bind(JSON.stringify([{ page: 1, text: "Bellman-Ford handles negative edge weights by relaxing all edges |V|-1 times." }])),
      ]);

      // Cross-tenant course creation rejected 404
      const apiB = createTestApp(db, { user: userB });
      expect((await apiB.fetch("/api/tutor/conversations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ course_id: restoredCourse, language: "en" }),
      })).status).toBe(404);

      // Restored course ID + 250-char PDF name + deduplicated citations
      const dupProvider: GroundedProvider = {
        async complete() {
          return JSON.stringify({
            supported: true,
            answer: "Bellman-Ford relaxes every edge |V|-1 times [1].",
            citations: [{ id: "1" }, { id: "1" }],
          });
        },
      };
      const api = createTestApp(db, { localProvider: dupProvider });
      const created = await api.fetch("/api/tutor/conversations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ course_id: restoredCourse, language: "en" }),
      });
      expect(created.status).toBe(201);
      const conv = (await created.json()) as { id: string };

      const turn = await api.fetch(`/api/tutor/conversations/${conv.id}/turns`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: "How does Bellman-Ford handle negative weights?", mode: "explain" }),
      });
      expect(turn.status).toBe(200);
      const detail = (await (await api.fetch(`/api/tutor/conversations/${conv.id}`)).json()) as {
        messages: { role: string; citations: { name: string }[] }[];
      };
      const tutorMsg = detail.messages.find((m) => m.role === "tutor")!;
      expect(tutorMsg.citations).toHaveLength(1);
      expect(tutorMsg.citations[0].name).toBe(longName);

      // Grouped/range citation and marker-only prose rejected 502
      const rangeApi = createTestApp(db, {
        localProvider: {
          async complete() {
            return JSON.stringify({
              supported: true,
              answer: "Bellman-Ford works [1] and see [1-3].",
              citations: [{ id: "1" }],
            });
          },
        },
      });
      expect((await rangeApi.fetch(`/api/tutor/conversations/${conv.id}/turns`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: "How does Bellman-Ford handle negative weights?", mode: "explain" }),
      })).status).toBe(502);

      // External provider HTTP outage maps to 503 and daily account budget enforces 429 on 4th attempt
      const extOutageApi = createTestApp(db, {
        externalProvider: {
          async complete() {
            throw new Error("External AI unavailable");
          },
        },
      });
      const preview = async () => (await (await extOutageApi.fetch(`/api/tutor/conversations/${conv.id}/external-preview`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: "Bellman-Ford negative weights", mode: "explain" }),
      })).json()) as { ticket: string };

      const p1 = await preview();
      const outageRes = await extOutageApi.fetch(`/api/tutor/conversations/${conv.id}/external-turn`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: "Bellman-Ford negative weights", mode: "explain", ticket: p1.ticket, consent: true }),
      });
      expect(outageRes.status).toBe(503);

      // Exhaust remaining 2 daily attempts (3 total for account) then 4th returns 429
      const okExtApi = createTestApp(db, { externalProvider: dupProvider });
      for (let i = 0; i < 2; i++) {
        const p = await preview();
        const res = await okExtApi.fetch(`/api/tutor/conversations/${conv.id}/external-turn`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ message: "Bellman-Ford negative weights", mode: "explain", ticket: p.ticket, consent: true }),
        });
        expect(res.status).toBe(200);
      }
      const p4 = await preview();
      const limited = await okExtApi.fetch(`/api/tutor/conversations/${conv.id}/external-turn`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: "Bellman-Ford negative weights", mode: "explain", ticket: p4.ticket, consent: true }),
      });
      expect(limited.status).toBe(429);
    } finally {
      db.close();
    }
  });
});
