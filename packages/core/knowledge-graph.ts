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

export const knowledgeGraphSuggestInput = z.object({
  course_id: z.string().min(1).max(100),
  include_cross_module: z.boolean().default(false),
  use_ai: z.boolean().default(false),
  language: z.enum(["en", "de", "vi"]).default("en"),
  max_suggestions: z.number().int().min(1).max(20).default(10),
});
export type KnowledgeGraphSuggestInput = z.infer<typeof knowledgeGraphSuggestInput>;

export const knowledgeGraphSuggestion = z.object({
  course_id: z.string().min(1).max(100),
  target_course_id: z.string().min(1).max(100),
  from_topic: topic,
  to_topic: topic,
  kind: knowledgeGraphKind,
  confidence: knowledgeGraphConfidence,
  source_card_id: z.string().uuid(),
  source: libraryPageEvidence,
  reason: z.string().trim().min(1).max(240),
  existing_relation_id: z.string().uuid().optional(),
  existing_version: z.number().int().positive().optional(),
}).refine(({ course_id, target_course_id, from_topic, to_topic }) =>
  target_course_id !== course_id || normTopic(from_topic) !== normTopic(to_topic));
export type KnowledgeGraphSuggestion = z.infer<typeof knowledgeGraphSuggestion>;

export const knowledgeGraphSuggestResponse = z.object({
  suggestions: z.array(knowledgeGraphSuggestion).max(20),
  skipped_existing: z.number().int().min(0),
  dropped_unverified: z.number().int().min(0),
});
export type KnowledgeGraphSuggestResponse = z.infer<typeof knowledgeGraphSuggestResponse>;

export type GraphEvidenceCard = {
  id: string;
  course_id: string;
  topic: string;
  prompt: string;
  body: string;
  source: z.infer<typeof libraryPageEvidence>;
};

const prerequisiteCuePattern =
  /\b(?:requires?|depends?\s+on|prerequisite|builds?\s+on|based\s+on|assumes?|uses?|voraussetzt|basiert\s+auf|baut\s+auf|setzt\b[^.]{0,40}\bvoraus|benotigt|dua\s+tren|can\s+co|dieu\s+kien\s+tien\s+quyet)\b/iu;

export function normTopic(value: string) {
  return normalizeSearch(value).trim().replace(/\s+/gu, " ");
}

function escapeRegExp(text: string) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function mentionsTopic(normalizedText: string, normalizedTopic: string) {
  if (normalizedTopic.length < 3) return false;
  const pattern = new RegExp(`(?:^|[^\\p{L}\\p{N}])${escapeRegExp(normalizedTopic)}(?:$|[^\\p{L}\\p{N}])`, "u");
  return pattern.test(normalizedText);
}

export function relationPairKey(courseId: string, targetCourseId: string, fromTopic: string, toTopic: string) {
  return `${courseId}\u0000${targetCourseId}\u0000${normTopic(fromTopic)}\u0000${normTopic(toTopic)}`;
}

export function indexExistingRelations<T extends Pick<KnowledgeGraphRelation, "id" | "version" | "course_id" | "target_course_id" | "from_topic" | "to_topic" | "kind" | "confidence">>(
  existingRelations: readonly T[],
) {
  const byPairAndKind = new Map<string, T>();
  const byPairAnyKind = new Map<string, T>();
  for (const rel of existingRelations) {
    const pairKey = relationPairKey(rel.course_id, rel.target_course_id, rel.from_topic, rel.to_topic);
    const kindKey = `${pairKey}\u0000${rel.kind}`;
    if (!byPairAndKind.has(kindKey)) byPairAndKind.set(kindKey, rel);
    if (!byPairAnyKind.has(pairKey)) byPairAnyKind.set(pairKey, rel);
  }
  return {
    match(pairKey: string, kind: KnowledgeGraphKind) {
      return byPairAndKind.get(`${pairKey}\u0000${kind}`) ?? byPairAnyKind.get(pairKey);
    },
  };
}

/**
 * Deterministically propose source-linked concept and prerequisite relations
 * from owned active study cards without mutating persisted relations.
 */
export function proposeConceptRelationsDeterministic(
  cards: readonly GraphEvidenceCard[],
  existingRelations: readonly Pick<KnowledgeGraphRelation, "id" | "version" | "course_id" | "target_course_id" | "from_topic" | "to_topic" | "kind" | "confidence">[],
  options: {
    primaryCourseId: string;
    includeCrossModule: boolean;
    maxSuggestions?: number;
  },
): KnowledgeGraphSuggestResponse {
  const maxSuggestions = options.maxSuggestions ?? 10;
  const existingIndex = indexExistingRelations(existingRelations);

  // Canonical topic catalog per course, tracking earliest page per document across all cards.
  type TopicCatalogEntry = {
    course_id: string;
    topic: string;
    norm: string;
    minPageByDoc: Map<string, number>;
  };
  const catalogByKey = new Map<string, TopicCatalogEntry>();
  for (const card of cards) {
    if (!options.includeCrossModule && card.course_id !== options.primaryCourseId) continue;
    const norm = normTopic(card.topic);
    if (norm.length < 3) continue;
    const key = `${card.course_id}\u0000${norm}`;
    let entry = catalogByKey.get(key);
    if (!entry) {
      entry = {
        course_id: card.course_id,
        topic: card.topic,
        norm,
        minPageByDoc: new Map(),
      };
      catalogByKey.set(key, entry);
    }
    if (card.source.page !== null) {
      const prevPage = entry.minPageByDoc.get(card.source.document_id);
      if (prevPage === undefined || card.source.page < prevPage) {
        entry.minPageByDoc.set(card.source.document_id, card.source.page);
      }
    }
  }

  const candidateTopics = [...catalogByKey.values()];
  const proposed = new Map<string, KnowledgeGraphSuggestion>();
  const skippedKeys = new Set<string>();

  for (const card of cards) {
    if (!options.includeCrossModule && card.course_id !== options.primaryCourseId) continue;
    const cardTopicNorm = normTopic(card.topic);
    if (!cardTopicNorm) continue;
    const combinedNorm = normTopic(`${card.prompt} ${card.body} ${card.source.quote}`);
    const hasPrereqCue = prerequisiteCuePattern.test(combinedNorm);

    for (const ref of candidateTopics) {
      if (ref.course_id === card.course_id && ref.norm === cardTopicNorm) continue;
      if (!options.includeCrossModule && (ref.course_id !== options.primaryCourseId || card.course_id !== options.primaryCourseId)) continue;
      if (options.includeCrossModule && ref.course_id !== options.primaryCourseId && card.course_id !== options.primaryCourseId) continue;
      if (!mentionsTopic(combinedNorm, ref.norm)) continue;

      const refMinPage = ref.minPageByDoc.get(card.source.document_id);
      const sameDocEarlierPage =
        refMinPage !== undefined &&
        card.source.page !== null &&
        refMinPage < card.source.page;

      const isPrerequisite = hasPrereqCue || sameDocEarlierPage;
      const kind: KnowledgeGraphKind = isPrerequisite ? "prerequisite" : "related";
      const confidence: KnowledgeGraphConfidence =
        hasPrereqCue && sameDocEarlierPage ? "high" : hasPrereqCue || sameDocEarlierPage ? "medium" : "low";
      const reason = hasPrereqCue
        ? `Card for "${card.topic}" explicitly references "${ref.topic}" as a prerequisite or dependency.`
        : sameDocEarlierPage
          ? `"${ref.topic}" appears earlier in the same source document and is referenced in "${card.topic}".`
          : `Card evidence for "${card.topic}" references "${ref.topic}".`;

      const relCourseId = card.course_id;
      const relTargetCourseId = ref.course_id;
      const fromTopic = isPrerequisite && relCourseId === relTargetCourseId ? ref.topic : card.topic;
      const toTopic = isPrerequisite && relCourseId === relTargetCourseId ? card.topic : ref.topic;
      const effectiveKind: KnowledgeGraphKind =
        relCourseId === relTargetCourseId ? kind : "related";

      const pairKey = relationPairKey(relCourseId, relTargetCourseId, fromTopic, toTopic);
      const existing = existingIndex.match(pairKey, effectiveKind);
      if (existing && existing.kind === effectiveKind && existing.confidence === confidence) {
        skippedKeys.add(`${pairKey}\u0000${effectiveKind}`);
        continue;
      }

      const rank = { high: 3, medium: 2, low: 1 };
      const propKey = `${pairKey}\u0000${effectiveKind}`;
      const prev = proposed.get(propKey);
      if (prev && rank[prev.confidence] >= rank[confidence]) continue;

      proposed.set(propKey, {
        course_id: relCourseId,
        target_course_id: relTargetCourseId,
        from_topic: fromTopic,
        to_topic: toTopic,
        kind: effectiveKind,
        confidence,
        source_card_id: card.id,
        source: card.source,
        reason: reason.slice(0, 240),
        ...(existing ? { existing_relation_id: existing.id, existing_version: existing.version } : {}),
      });
    }
  }

  const confOrder = { high: 0, medium: 1, low: 2 };
  const sorted = [...proposed.values()]
    .sort((a, b) =>
      confOrder[a.confidence] - confOrder[b.confidence] ||
      (a.kind === b.kind ? 0 : a.kind === "prerequisite" ? -1 : 1) ||
      a.from_topic.localeCompare(b.from_topic) ||
      a.to_topic.localeCompare(b.to_topic),
    )
    .slice(0, maxSuggestions);

  return knowledgeGraphSuggestResponse.parse({
    suggestions: sorted,
    skipped_existing: skippedKeys.size,
    dropped_unverified: 0,
  });
}
