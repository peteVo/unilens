import { z } from "zod";
import { libraryPageEvidence } from "./library-evidence";
import { normalizeSearch } from "./search";

export const knowledgeGraphLimit = 200;
const topic = z.string().trim().min(1).max(80);
export const knowledgeGraphKind = z.enum(["prerequisite", "related"]);
export const knowledgeGraphConfidence = z.enum(["high", "medium", "low"]);

const relationInput = z.object({
  course_id: z.string().min(1).max(100),
  target_course_id: z.string().min(1).max(100).optional(),
  from_topic: topic,
  to_topic: topic,
  kind: knowledgeGraphKind,
  confidence: knowledgeGraphConfidence,
  source_card_id: z.string().uuid(),
}).refine(({ course_id, target_course_id, from_topic, to_topic }) =>
  (target_course_id ?? course_id) !== course_id || normalizeSearch(from_topic) !== normalizeSearch(to_topic));

export const knowledgeGraphCreate = relationInput;
export const knowledgeGraphEdit = z.object({
  expected_version: z.number().int().positive(),
  kind: knowledgeGraphKind,
  confidence: knowledgeGraphConfidence,
});
export const knowledgeGraphRelation = relationInput.safeExtend({
  id: z.string().uuid(),
  target_course_id: z.string().min(1).max(100),
  source_prompt: z.string().trim().min(1).max(1500),
  source_topic: topic,
  source: libraryPageEvidence,
  version: z.number().int().positive(),
  created_at: z.iso.datetime(),
  updated_at: z.iso.datetime(),
});
export const knowledgeGraphWorkspace = z.object({
  relations: z.array(knowledgeGraphRelation).max(knowledgeGraphLimit),
});

export type KnowledgeGraphKind = z.infer<typeof knowledgeGraphKind>;
export type KnowledgeGraphConfidence = z.infer<typeof knowledgeGraphConfidence>;
export type KnowledgeGraphCreate = z.infer<typeof knowledgeGraphCreate>;
export type KnowledgeGraphEdit = z.infer<typeof knowledgeGraphEdit>;
export type KnowledgeGraphRelation = z.infer<typeof knowledgeGraphRelation>;
export type KnowledgeGraphWorkspace = z.infer<typeof knowledgeGraphWorkspace>;

export function knowledgeGraphNodeKey(courseId: string, topicName: string) {
  return courseId + "\u0000" + topicName;
}

export function knowledgeGraphNodes(relations: KnowledgeGraphRelation[]) {
  const nodes = new Map<string, { key: string; course_id: string; topic: string }>();
  for (const relation of relations) {
    for (const [courseId, name] of [[relation.course_id, relation.from_topic], [relation.target_course_id, relation.to_topic]]) {
      const key = knowledgeGraphNodeKey(courseId, name);
      if (!nodes.has(key)) nodes.set(key, { key, course_id: courseId, topic: name });
    }
  }
  return [...nodes.values()].sort((left, right) =>
    left.topic.localeCompare(right.topic) || left.course_id.localeCompare(right.course_id));
}
