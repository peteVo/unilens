import { materialPassages, type Material, type Passage } from "./materials";

const candidateLimit = 16;
const semanticThreshold = 0.62;
const rankOffset = 60;

export type PassageEmbedding = (texts: string[]) => Promise<number[][]>;

function cosine(left: number[], right: number[]) {
  if (!left.length || left.length !== right.length) return 0;
  let dot = 0, leftNorm = 0, rightNorm = 0;
  for (let index = 0; index < left.length; index++) {
    dot += left[index] * right[index];
    leftNorm += left[index] ** 2;
    rightNorm += right[index] ** 2;
  }
  const score = dot / (Math.sqrt(leftNorm) * Math.sqrt(rightNorm));
  return Number.isFinite(score) ? score : 0;
}

function sourceKey(source: Passage) {
  return JSON.stringify([source.material_id, source.page, source.text]);
}

function samplePassages(materials: Material[], lexical: Passage[], question: string) {
  const size = candidateLimit - lexical.length;
  const sample: Passage[] = [];
  let count = 0;
  let state = 0;
  for (const character of question) state = Math.imul(state, 31) + character.codePointAt(0)!;
  // Reservoir sampling gives passages throughout the module a chance while using fixed memory.
  for (const passage of materialPassages(materials)) {
    if (lexical.some(({ material_id, page, text }) =>
      material_id === passage.material_id && page === passage.page && text === passage.text,
    )) continue;
    count++;
    if (sample.length < size) {
      sample.push(passage);
      continue;
    }
    state = Math.imul(state, 1664525) + 1013904223 >>> 0;
    const slot = Math.floor(state / 0x100000000 * count);
    if (slot < size) sample[slot] = passage;
  }
  return sample;
}

export async function combineSemanticPassages(
  materials: Material[],
  question: string,
  lexical: Passage[],
  embed: PassageEmbedding,
): Promise<Passage[]> {
  const lexicalMatches = lexical.slice(0, 8);
  const candidates = [...lexicalMatches, ...samplePassages(materials, lexicalMatches, question)];
  if (!candidates.length) return lexical;

  const [query, ...vectors] = await embed([
    question,
    ...candidates.map(({ name, text }) => name + "\n" + text),
  ]);
  if (!query || vectors.length !== candidates.length ||
    vectors.some((vector) => vector.length !== query.length))
    throw new Error("Embedding response does not match the candidate batch.");

  const ranked = candidates
    .map((source, index) => ({ source, score: cosine(query, vectors[index]) }))
    .filter(({ score }) => score >= semanticThreshold)
    .sort((left, right) => right.score - left.score)
    .map(({ source }) => source);
  if (!ranked.length) return lexical;

  const scores = new Map<string, { source: Passage; score: number }>();
  for (const ranking of [lexicalMatches, ranked]) {
    const counted = new Set<string>();
    ranking.forEach((source, index) => {
      const key = sourceKey(source);
      if (counted.has(key)) return;
      counted.add(key);
      const score = (scores.get(key)?.score ?? 0) + 1 / (rankOffset + index + 1);
      scores.set(key, { source, score });
    });
  }
  return [...scores.values()]
    .sort((left, right) => right.score - left.score)
    .slice(0, 8)
    .map(({ source }, index) => ({ ...source, id: String(index + 1) }));
}
