import path from "node:path";
import { describe, expect, it } from "vitest";
import { Hono } from "hono";
import {
  knowledgeGraphNodes,
  proposeConceptRelationsDeterministic,
  type GraphEvidenceCard,
  type KnowledgeGraphRelation,
} from "../packages/core/knowledge-graph";
import { OllamaCloudStatusError } from "../packages/core/local-ollama";
import { knowledgeGraph } from "../apps/api/knowledge-graph";
import type { GroundedProvider } from "../apps/api/grounded-provider";
import { openD1Database } from "../apps/desktop/d1-adapter.mjs";

const migrationsDir = path.resolve("migrations");
const userA = "11111111-1111-4111-8111-111111111111";
const userB = "22222222-2222-4222-8222-222222222222";
const courseAlgo = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const courseMath = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const cardGraph = "10000000-0000-4000-8000-000000000001";
const cardDijkstra = "10000000-0000-4000-8000-000000000002";
const cardHeap = "10000000-0000-4000-8000-000000000003";
const cardEigen = "10000000-0000-4000-8000-000000000004";

function openTestDb() {
  return openD1Database(":memory:", { migrationsDir }) as unknown as D1Database & { close(): void };
}

function createGraphApp(
  db: D1Database,
  options: { user?: string; provider?: GroundedProvider; localModel?: string } = {},
) {
  const app = new Hono();
  app.use("/api/graph/*", async (c, next) => {
    (c as unknown as { set: (k: string, v: string) => void }).set("user", options.user ?? userA);
    await next();
  });
  app.route("/api/graph", knowledgeGraph);
  return {
    fetch: (p: string, init?: RequestInit) =>
      app.fetch(new Request(`http://localhost${p}`, init), {
        DB: db,
        LOCAL_AI_MODEL: options.localModel ?? "qwen2.5:1.5b",
        GRAPH_PROVIDER: options.provider,
      } as never),
  };
}

async function seedGraphWorkspace(db: D1Database) {
  const src = (docId: string, page: number, quote: string) =>
    JSON.stringify({
      document_id: docId,
      revision_id: "rev-" + docId,
      name: docId + ".pdf",
      page,
      saved_index: null,
      quote,
    });
  await db.batch([
    db.prepare("INSERT INTO users(id,email,password_hash,salt,created_at) VALUES (?,?,?,?,?)")
      .bind(userA, "a@example.test", "h", "s", "2026-10-01T00:00:00Z"),
    db.prepare("INSERT INTO users(id,email,password_hash,salt,created_at) VALUES (?,?,?,?,?)")
      .bind(userB, "b@example.test", "h", "s", "2026-10-01T00:00:00Z"),
    db.prepare("INSERT INTO courses(id,user_id,code,name,color) VALUES (?,?,?,?,?)")
      .bind(courseAlgo, userA, "ALGO", "Algorithms", "#3366cc"),
    db.prepare("INSERT INTO courses(id,user_id,code,name,color) VALUES (?,?,?,?,?)")
      .bind(courseMath, userA, "LA", "Linear Algebra", "#cc3366"),
    db.prepare(
      `INSERT INTO study_cards(id,user_id,course_id,content,source,archived,version,content_version,box,due_day,created_at,updated_at)
       VALUES (?,?,?,?,?,0,1,1,0,'2026-10-10','2026-10-01T00:00:00Z','2026-10-01T00:00:00Z')`,
    ).bind(
      cardGraph, userA, courseAlgo,
      JSON.stringify({ kind: "flashcard", topic: "Priority Queue", prompt: "What operations does a priority queue support?", answer: "Insert and extract-min." }),
      src("algo", 3, "A priority queue supports insert and extract-min in logarithmic time."),
    ),
    db.prepare(
      `INSERT INTO study_cards(id,user_id,course_id,content,source,archived,version,content_version,box,due_day,created_at,updated_at)
       VALUES (?,?,?,?,?,0,1,1,0,'2026-10-10','2026-10-02T00:00:00Z','2026-10-02T00:00:00Z')`,
    ).bind(
      cardDijkstra, userA, courseAlgo,
      JSON.stringify({
        kind: "flashcard",
        topic: "Dijkstra Algorithm",
        prompt: "What data structure does Dijkstra depend on?",
        answer: "Dijkstra depends on a Priority Queue and non-negative weights; Spectral Clustering uses related graph matrices.",
      }),
      src("algo", 12, "Dijkstra algorithm requires a Priority Queue for efficient vertex extraction and connects to Eigenvalues in spectral graph theory."),
    ),
    db.prepare(
      `INSERT INTO study_cards(id,user_id,course_id,content,source,archived,version,content_version,box,due_day,created_at,updated_at)
       VALUES (?,?,?,?,?,0,1,1,0,'2026-10-10','2026-10-03T00:00:00Z','2026-10-03T00:00:00Z')`,
    ).bind(
      cardHeap, userA, courseAlgo,
      JSON.stringify({ kind: "flashcard", topic: "Binary Heap", prompt: "How is a Priority Queue implemented?", answer: "A Binary Heap implements a Priority Queue." }),
      src("algo", 6, "A binary heap provides an array-backed implementation of a Priority Queue."),
    ),
    db.prepare(
      `INSERT INTO study_cards(id,user_id,course_id,content,source,archived,version,content_version,box,due_day,created_at,updated_at)
       VALUES (?,?,?,?,?,0,1,1,0,'2026-10-10','2026-10-04T00:00:00Z','2026-10-04T00:00:00Z')`,
    ).bind(
      cardEigen, userA, courseMath,
      JSON.stringify({ kind: "flashcard", topic: "Eigenvalues", prompt: "Define eigenvalues of a matrix.", answer: "Scalars lambda where Av = lambda v." }),
      src("math", 4, "Eigenvalues satisfy det(A - lambda I) = 0."),
    ),
  ]);
}

describe("M22 automatic concept graph suggestions", () => {
  it("proposes deterministic source-linked prerequisites without mutating study_relations, supports accept/merge and gates cross-module opt-in", async () => {
    const db = openTestDb();
    try {
      await seedGraphWorkspace(db);
      const api = createGraphApp(db);

      // Single-module mode: proposes Priority Queue -> Dijkstra Algorithm (high confidence prerequisite), never includes Linear Algebra
      const singleRes = await api.fetch("/api/graph/suggestions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ course_id: courseAlgo, include_cross_module: false, use_ai: false }),
      });
      expect(singleRes.status).toBe(200);
      const single = (await singleRes.json()) as {
        suggestions: {
          course_id: string;
          target_course_id: string;
          from_topic: string;
          to_topic: string;
          kind: string;
          confidence: string;
          source_card_id: string;
          existing_relation_id?: string;
        }[];
      };
      expect(single.suggestions.length).toBeGreaterThanOrEqual(1);
      const pqToDijkstra = single.suggestions.find(
        (s) => s.from_topic === "Priority Queue" && s.to_topic === "Dijkstra Algorithm",
      )!;
      expect(pqToDijkstra).toBeDefined();
      expect(pqToDijkstra.kind).toBe("prerequisite");
      expect(pqToDijkstra.confidence).toBe("high");
      expect(pqToDijkstra.source_card_id).toBe(cardDijkstra);
      expect(single.suggestions.every((s) => s.target_course_id === courseAlgo)).toBe(true);

      // Zero silent mutations before explicit acceptance
      const countBefore = await db.prepare("SELECT COUNT(*) AS n FROM study_relations").first<{ n: number }>();
      expect(Number(countBefore?.n ?? 0)).toBe(0);

      // Explicit accept as low-confidence "related", then re-run suggestions -> surfaces merge target (existing_relation_id)
      const acceptRes = await api.fetch("/api/graph/relations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          course_id: pqToDijkstra.course_id,
          target_course_id: pqToDijkstra.target_course_id,
          from_topic: pqToDijkstra.from_topic,
          to_topic: pqToDijkstra.to_topic,
          kind: "related",
          confidence: "low",
          source_card_id: pqToDijkstra.source_card_id,
        }),
      });
      expect(acceptRes.status).toBe(201);
      const accepted = (await acceptRes.json()) as { id: string; version: number };

      const mergeCheck = (await (await api.fetch("/api/graph/suggestions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ course_id: courseAlgo, include_cross_module: false, use_ai: false }),
      })).json()) as { suggestions: { from_topic: string; to_topic: string; existing_relation_id?: string; existing_version?: number }[] };
      const mergeCandidate = mergeCheck.suggestions.find(
        (s) => s.from_topic === "Priority Queue" && s.to_topic === "Dijkstra Algorithm",
      )!;
      expect(mergeCandidate.existing_relation_id).toBe(accepted.id);
      expect(mergeCandidate.existing_version).toBe(accepted.version);

      // Explicit merge via PATCH upgrades existing relation cleanly
      const mergedRes = await api.fetch(`/api/graph/relations/${accepted.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          expected_version: accepted.version,
          kind: "prerequisite",
          confidence: "high",
        }),
      });
      expect(mergedRes.status).toBe(200);

      // Once identical, suggestion is skipped rather than repeated
      const afterMerge = (await (await api.fetch("/api/graph/suggestions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ course_id: courseAlgo, include_cross_module: false, use_ai: false }),
      })).json()) as { suggestions: { from_topic: string; to_topic: string }[]; skipped_existing: number };
      expect(afterMerge.skipped_existing).toBeGreaterThanOrEqual(1);
      expect(afterMerge.suggestions.some((s) => s.from_topic === "Priority Queue" && s.to_topic === "Dijkstra Algorithm")).toBe(false);

      // Explicit cross-module opt-in discovers Algorithms -> Linear Algebra (Eigenvalues)
      const crossRes = await api.fetch("/api/graph/suggestions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ course_id: courseAlgo, include_cross_module: true, use_ai: false }),
      });
      expect(crossRes.status).toBe(200);
      const cross = (await crossRes.json()) as {
        suggestions: { course_id: string; target_course_id: string; from_topic: string; to_topic: string; source_card_id: string }[];
      };
      const crossLink = cross.suggestions.find((s) => s.target_course_id === courseMath);
      expect(crossLink).toBeDefined();
      expect(crossLink!.course_id).toBe(courseAlgo);
      expect(crossLink!.to_topic).toBe("Eigenvalues");
      // Cross-module suggestion can be accepted directly via POST /relations
      const acceptCross = await api.fetch("/api/graph/relations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          course_id: crossLink!.course_id,
          target_course_id: crossLink!.target_course_id,
          from_topic: crossLink!.from_topic,
          to_topic: crossLink!.to_topic,
          kind: "related",
          confidence: "medium",
          source_card_id: crossLink!.source_card_id,
        }),
      });
      expect(acceptCross.status).toBe(201);
    } finally {
      db.close();
    }
  });

  it("verifies AI graph suggestions strictly against owned cards, drops unverified/self-loops/unauthorized cross-module links and handles outages", async () => {
    const db = openTestDb();
    try {
      await seedGraphWorkspace(db);
      const api = createGraphApp(db, {
        provider: {
          async complete() {
            return JSON.stringify({
              suggestions: [
                {
                  source_card_id: cardDijkstra,
                  target_course_id: courseAlgo,
                  from_topic: "Priority Queue",
                  to_topic: "Dijkstra Algorithm",
                  kind: "prerequisite",
                  confidence: "high",
                  reason: "Dijkstra requires a priority queue for vertex extraction.",
                },
                {
                  // Hallucinated card id -> dropped
                  source_card_id: "99999999-9999-4999-8999-999999999999",
                  target_course_id: courseAlgo,
                  from_topic: "A",
                  to_topic: "B",
                  kind: "related",
                  confidence: "low",
                  reason: "Invented.",
                },
                {
                  // Self-loop -> dropped
                  source_card_id: cardDijkstra,
                  target_course_id: courseAlgo,
                  from_topic: "Dijkstra Algorithm",
                  to_topic: "dijkstra algorithm",
                  kind: "related",
                  confidence: "low",
                  reason: "Self.",
                },
                {
                  // Cross-module when disabled -> dropped
                  source_card_id: cardDijkstra,
                  target_course_id: courseMath,
                  from_topic: "Dijkstra Algorithm",
                  to_topic: "Eigenvalues",
                  kind: "related",
                  confidence: "medium",
                  reason: "Cross module.",
                },
              ],
            });
          },
        },
      });

      const res = await api.fetch("/api/graph/suggestions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ course_id: courseAlgo, include_cross_module: false, use_ai: true }),
      });
      expect(res.status).toBe(200);
      const data = (await res.json()) as {
        suggestions: { from_topic: string; source: { quote: string } }[];
        dropped_unverified: number;
      };
      expect(data.suggestions).toHaveLength(1);
      expect(data.dropped_unverified).toBe(3);
      expect(data.suggestions[0].source.quote).toContain("Priority Queue");

      // Cross-tenant rejected 404
      const apiB = createGraphApp(db, { user: userB });
      expect((await apiB.fetch("/api/graph/suggestions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ course_id: courseAlgo, use_ai: false }),
      })).status).toBe(404);

      // Provider outage returns 503
      const outageApi = createGraphApp(db, {
        provider: {
          async complete() {
            throw new OllamaCloudStatusError();
          },
        },
      });
      expect((await outageApi.fetch("/api/graph/suggestions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ course_id: courseAlgo, use_ai: true }),
      })).status).toBe(503);
    } finally {
      db.close();
    }
  });

  it("scales deterministic concept suggestion extraction and node indexing across 150 cards and 200 relations within budget", () => {
    const cards: GraphEvidenceCard[] = [];
    for (let i = 0; i < 150; i++) {
      const prev = i > 0 ? `Concept ${i - 1}` : "Foundations";
      cards.push({
        id: `10000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`,
        course_id: i % 4 === 0 ? courseMath : courseAlgo,
        topic: `Concept ${i}`,
        prompt: `Explain Concept ${i}`,
        body: `Concept ${i} builds on ${prev}.`,
        source: {
          document_id: "doc-scale",
          revision_id: "rev-scale",
          name: "Textbook.pdf",
          page: i + 1,
          saved_index: null,
          quote: `Section ${i + 1}: Concept ${i} requires ${prev} for correctness.`,
        },
      });
    }
    const existing: KnowledgeGraphRelation[] = Array.from({ length: 200 }, (_, i) => ({
      id: `20000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`,
      course_id: courseAlgo,
      target_course_id: courseAlgo,
      from_topic: `Node ${i}`,
      to_topic: `Node ${i + 1}`,
      kind: "prerequisite",
      confidence: "medium",
      source_card_id: cards[0].id,
      source_prompt: "Prompt",
      source_topic: "Concept 0",
      source: cards[0].source,
      version: 1,
      created_at: "2026-10-01T00:00:00Z",
      updated_at: "2026-10-01T00:00:00Z",
    }));

    const t0 = performance.now();
    const result = proposeConceptRelationsDeterministic(cards, existing, {
      primaryCourseId: courseAlgo,
      includeCrossModule: true,
      maxSuggestions: 20,
    });
    const nodes = knowledgeGraphNodes(existing);
    const elapsedMs = performance.now() - t0;

    expect(result.suggestions.length).toBe(20);
    expect(nodes.length).toBe(201);
    expect(elapsedMs).toBeLessThan(500);
  });

  it("handles coexisting related+prerequisite relations, multiline quotes, archived cards and single malformed AI items cleanly", async () => {
    const db = openTestDb();
    try {
      await seedGraphWorkspace(db);
      // Add both `related` (low) and `prerequisite` (high) on the same topic pair:
      // `related` has a lexicographically earlier ID to prove same-kind matching wins over unordered fallback.
      await db.batch([
        db.prepare(
          `INSERT INTO study_relations(id,user_id,course_id,target_course_id,from_topic,to_topic,kind,confidence,source_card_id,source,source_prompt,source_topic,version,created_at,updated_at)
           SELECT '00000000-0000-4000-8000-000000000001',c.user_id,c.course_id,c.course_id,'Priority Queue','Dijkstra Algorithm','related','low',c.id,c.source,'p','t',1,'2026-10-05T00:00:00Z','2026-10-05T00:00:00Z'
           FROM study_cards c WHERE c.id=?`,
        ).bind(cardDijkstra),
        db.prepare(
          `INSERT INTO study_relations(id,user_id,course_id,target_course_id,from_topic,to_topic,kind,confidence,source_card_id,source,source_prompt,source_topic,version,created_at,updated_at)
           SELECT '99999999-0000-4000-8000-000000000001',c.user_id,c.course_id,c.course_id,'Priority Queue','Dijkstra Algorithm','prerequisite','high',c.id,c.source,'p','t',1,'2026-10-05T00:00:00Z','2026-10-05T00:00:00Z'
           FROM study_cards c WHERE c.id=?`,
        ).bind(cardDijkstra),
        // Multiline quote mentioning "Priority\nQueue" + archived card that must be excluded
        db.prepare(
          `INSERT INTO study_cards(id,user_id,course_id,content,source,archived,version,content_version,box,due_day,created_at,updated_at)
           VALUES ('10000000-0000-4000-8000-000000000009',?,?,?, ?,0,1,1,0,'2026-10-10','2026-10-05T00:00:00Z','2026-10-05T00:00:00Z')`,
        ).bind(
          userA, courseAlgo,
          JSON.stringify({ kind: "flashcard", topic: "Prim Algorithm", prompt: "What does Prim require?", answer: "A Priority\n  Queue." }),
          JSON.stringify({ document_id: "algo", revision_id: "rev-algo", name: "algo.pdf", page: 15, saved_index: null, quote: "Prim builds on a Priority\nQueue." }),
        ),
        db.prepare(
          `INSERT INTO study_cards(id,user_id,course_id,content,source,archived,version,content_version,box,due_day,created_at,updated_at)
           VALUES ('10000000-0000-4000-8000-000000000010',?,?,?, ?,1,1,1,0,'2026-10-10','2026-10-05T00:00:00Z','2026-10-05T00:00:00Z')`,
        ).bind(
          userA, courseAlgo,
          JSON.stringify({ kind: "flashcard", topic: "Archived Topic", prompt: "Archived", answer: "Requires Priority Queue." }),
          JSON.stringify({ document_id: "algo", revision_id: "rev-algo", name: "algo.pdf", page: 16, saved_index: null, quote: "Archived Topic requires Priority Queue." }),
        ),
      ]);

      const api = createGraphApp(db, {
        provider: {
          async complete() {
            return JSON.stringify({
              suggestions: [
                {
                  // Oversized reason (>240) should be dropped cleanly, not 502 the whole response!
                  source_card_id: cardDijkstra,
                  target_course_id: courseAlgo,
                  from_topic: "Binary Heap",
                  to_topic: "Dijkstra Algorithm",
                  kind: "prerequisite",
                  confidence: "medium",
                  reason: "x".repeat(300),
                },
                {
                  source_card_id: cardDijkstra,
                  target_course_id: courseAlgo,
                  from_topic: "Binary Heap",
                  to_topic: "Dijkstra Algorithm",
                  kind: "prerequisite",
                  confidence: "high",
                  reason: "Dijkstra uses a binary min-heap for extract-min.",
                },
              ],
            });
          },
        },
      });

      const det = (await (await api.fetch("/api/graph/suggestions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ course_id: courseAlgo, include_cross_module: false, use_ai: false }),
      })).json()) as { suggestions: { from_topic: string; to_topic: string }[]; skipped_existing: number };
      // Exact prerequisite (high) was matched & skipped, not confused with `related` (low)
      expect(det.skipped_existing).toBeGreaterThanOrEqual(1);
      expect(det.suggestions.some((s) => s.from_topic === "Priority Queue" && s.to_topic === "Dijkstra Algorithm")).toBe(false);
      // Multiline "Priority\nQueue" matched Prim Algorithm, and archived card was excluded
      expect(det.suggestions.some((s) => s.from_topic === "Priority Queue" && s.to_topic === "Prim Algorithm")).toBe(true);
      expect(det.suggestions.some((s) => s.to_topic === "Archived Topic")).toBe(false);

      // Single bad AI item dropped cleanly while valid sibling succeeds
      const aiRes = await api.fetch("/api/graph/suggestions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ course_id: courseAlgo, include_cross_module: false, use_ai: true }),
      });
      expect(aiRes.status).toBe(200);
      const aiData = (await aiRes.json()) as { suggestions: unknown[]; dropped_unverified: number };
      expect(aiData.suggestions).toHaveLength(1);
      expect(aiData.dropped_unverified).toBe(1);
    } finally {
      db.close();
    }
  });
});
