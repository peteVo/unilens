import { describe, expect, it } from "vitest";
import {
  knowledgeGraphCreate,
  knowledgeGraphNodeKey,
  knowledgeGraphNodes,
  knowledgeGraphRelation,
} from "../packages/core/knowledge-graph";

const source = {
  document_id: "notes", revision_id: null, name: "Algorithms notes", page: 3, saved_index: 1,
  quote: "A graph traversal visits every reachable vertex.",
};
const first = {
  id: "00000000-0000-4000-8000-000000000001", course_id: "algorithms", target_course_id: "algorithms",
  from_topic: "Graphs", to_topic: "Traversal", kind: "prerequisite" as const, confidence: "high" as const,
  source_card_id: "00000000-0000-4000-8000-000000000011", source_prompt: "Which traversal uses a queue?",
  source_topic: "Traversal", source, version: 1,
  created_at: "2026-12-05T10:00:00.000Z", updated_at: "2026-12-05T10:00:00.000Z",
};

describe("knowledge graph contracts", () => {
  it("rejects identical topics and accepts a cited relation", () => {
    const input = {
      course_id: "algorithms", from_topic: "Graphs", to_topic: "Traversal",
      kind: "prerequisite", confidence: "high", source_card_id: first.source_card_id,
    };
    expect(knowledgeGraphCreate.safeParse(input).success).toBe(true);
    expect(knowledgeGraphCreate.safeParse({ ...input, to_topic: " graphs " }).success).toBe(false);
    expect(knowledgeGraphCreate.safeParse({ ...input, to_topic: " graphs ", target_course_id: "data-structures" }).success).toBe(true);
    expect(knowledgeGraphCreate.safeParse({ ...input, confidence: "certain" }).success).toBe(false);
  });

  it("derives unique, sorted nodes and keeps modules separate", () => {
    const relation = knowledgeGraphRelation.parse(first);
    const other = knowledgeGraphRelation.parse({
      ...first, id: "00000000-0000-4000-8000-000000000002", course_id: "data-structures", target_course_id: "data-structures",
      from_topic: "Traversal", to_topic: "Graphs", source_card_id: "00000000-0000-4000-8000-000000000012",
    });
    const nodes = knowledgeGraphNodes([relation, other]);
    expect(nodes.map(({ topic, course_id }) => [topic, course_id])).toEqual([
      ["Graphs", "algorithms"],
      ["Graphs", "data-structures"],
      ["Traversal", "algorithms"],
      ["Traversal", "data-structures"],
    ]);
    expect(new Set(nodes.map(({ key }) => key)).size).toBe(4);
    expect(knowledgeGraphNodeKey("algorithms", "Graphs")).not.toBe(knowledgeGraphNodeKey("data-structures", "Graphs"));
    expect(knowledgeGraphNodes([{ ...relation, target_course_id: "data-structures" }])).toMatchObject([
      { topic: "Graphs", course_id: "algorithms" },
      { topic: "Traversal", course_id: "data-structures" },
    ]);
  });
});
