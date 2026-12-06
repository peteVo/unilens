import type { Material, Passage } from "./materials";
import { normalizeSearch } from "./search";

export const retrievalChunkMaxChars = 1200;
export const retrievalChunkOverlapChars = 200;
const semanticThreshold = 0.58;
const rrfOffset = 60;
const notationPattern =
  /[A-Za-z\u0370-\u03FF]\([A-Za-z0-9,\s^*/+\-[\]]{1,24}\)|[∑∫∂∇∀∃≤≥≠≈∈∉⊂⊆∪∩\u0391-\u03C9]|(?:[A-Za-z]{1,4}\d+|\d+[A-Za-z]{1,3})/gu;
const commonStopwords = new Set(
  "the and for are with this that what when where which how does explain please about from your can you was were have has had into than then is in on to of at by or an as it be do so no if we he my me up us und der die das ein eine einer einem einen ist sind war wie warum bitte mit von den des dem auf fur aus bei nach uber im am zu es er da um ab an so in bai cua cac cho mot nhung the nao tai sao gi hay toi la co va trong voi ve bi tu ma se di ra".split(
    " ",
  ),
);

export type RetrievalChunk = Passage & {
  source_kind: "material" | "revision";
  source_id: string;
  chunk_index: number;
  has_notation: boolean;
  embed_text: string;
};

export function foldText(text: string) {
  return normalizeSearch(text);
}

export function extractNotationTokens(text: string) {
  const matches = text.match(notationPattern) ?? [];
  return matches.map((token) => token.replace(/\s+/g, "").toLowerCase());
}

export function tokenizeRetrieval(text: string, dropStopwords = false) {
  const words = foldText(text).match(/\p{L}{2,}|\p{N}+/gu) ?? [];
  const filtered = dropStopwords ? words.filter((w) => !commonStopwords.has(w)) : words;
  const notation = extractNotationTokens(text);
  return [...filtered, ...notation];
}

function chooseSplitEnd(text: string, start: number, maxEnd: number) {
  if (maxEnd >= text.length) return text.length;
  const minEnd = start + Math.floor((maxEnd - start) * 0.55);
  // Prefer paragraph break, then newline, then sentence boundary, then whitespace.
  const paragraph = text.lastIndexOf("\n\n", maxEnd);
  if (paragraph >= minEnd) return paragraph;
  const line = text.lastIndexOf("\n", maxEnd);
  if (line >= minEnd) return line;
  for (let i = maxEnd - 1; i >= minEnd; i--) {
    const ch = text[i];
    if ((ch === "." || ch === "!" || ch === "?") && /\s/.test(text[i + 1] ?? " ")) return i + 1;
  }
  for (let i = maxEnd; i >= minEnd; i--) {
    if (/\s/.test(text[i] ?? "")) return i;
  }
  const code = text.charCodeAt(maxEnd - 1);
  if (code >= 0xd800 && code <= 0xdbff && maxEnd - 1 > start) return maxEnd - 1;
  return maxEnd;
}

function chooseNextStart(text: string, end: number, overlap: number, previousStart: number) {
  if (end >= text.length) return text.length;
  const target = Math.max(previousStart + 1, end - overlap);
  let next = target;
  while (next < end && next > previousStart + 1 && !/\s/.test(text[next - 1] ?? " ")) next++;
  return next < end ? next : target;
}

/** Split module materials into page-bound, sentence/notation-aware chunks preserving exact source substrings. */
export function chunkMaterials(
  materials: Material[],
  { maxChars = retrievalChunkMaxChars, overlapChars = retrievalChunkOverlapChars } = {},
): RetrievalChunk[] {
  const chunks: RetrievalChunk[] = [];
  for (const material of materials) {
    let chunkIndex = 0;
    for (const page of material.pages) {
      const raw = page.text;
      if (!raw.trim()) continue;
      if (raw.length <= maxChars) {
        chunks.push({
          id: "",
          source_kind: "material",
          source_id: material.id,
          material_id: material.id,
          name: material.name,
          source_url: material.source_url,
          page: page.page,
          ...(page.ocr ? { ocr: true } : {}),
          text: raw,
          chunk_index: chunkIndex++,
          has_notation: extractNotationTokens(raw).length > 0,
          embed_text: `${material.name}\n${raw}`,
        });
        continue;
      }
      let start = 0;
      while (start < raw.length) {
        const end = chooseSplitEnd(raw, start, start + maxChars);
        const slice = raw.slice(start, end);
        if (slice.trim()) {
          chunks.push({
            id: "",
            source_kind: "material",
            source_id: material.id,
            material_id: material.id,
            name: material.name,
            source_url: material.source_url,
            page: page.page,
            ...(page.ocr ? { ocr: true } : {}),
            text: slice,
            chunk_index: chunkIndex++,
            has_notation: extractNotationTokens(slice).length > 0,
            embed_text: `${material.name}\n${slice}`,
          });
        }
        if (end >= raw.length) break;
        const nextStart = chooseNextStart(raw, end, overlapChars, start);
        if (nextStart <= start) break;
        start = nextStart;
      }
    }
  }
  return chunks;
}

export function encodeFloat32Vector(vector: readonly number[]) {
  if (!vector.length) throw new Error("Empty embedding vector");
  const floats = new Float32Array(vector.length);
  for (let i = 0; i < vector.length; i++) {
    const value = vector[i];
    if (!Number.isFinite(value)) throw new Error("Non-finite embedding vector");
    floats[i] = value;
    if (!Number.isFinite(floats[i])) throw new Error("Non-finite embedding vector");
  }
  return new Uint8Array(floats.buffer, floats.byteOffset, floats.byteLength);
}

export function decodeFloat32Vector(bytes: Uint8Array | number[]) {
  const raw = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (!raw.byteLength || raw.byteLength % 4 !== 0)
    throw new Error("Invalid persisted embedding vector length");
  const copy = new Uint8Array(raw.byteLength);
  copy.set(raw);
  const floats = new Float32Array(copy.buffer);
  for (let i = 0; i < floats.length; i++) {
    if (!Number.isFinite(floats[i])) throw new Error("Non-finite persisted embedding vector");
  }
  return floats;
}

export function cosineSimilarity(left: ArrayLike<number>, right: ArrayLike<number>) {
  if (!left.length || left.length !== right.length) return 0;
  let dot = 0;
  let leftNorm = 0;
  let rightNorm = 0;
  for (let i = 0; i < left.length; i++) {
    const a = left[i];
    const b = right[i];
    dot += a * b;
    leftNorm += a * a;
    rightNorm += b * b;
  }
  const denom = Math.sqrt(leftNorm) * Math.sqrt(rightNorm);
  if (!denom) return 0;
  const score = dot / denom;
  return Number.isFinite(score) ? score : 0;
}

export function rankLexicalChunks(chunks: readonly RetrievalChunk[], question: string, limit = 16) {
  const queryTerms = [...new Set(tokenizeRetrieval(question, true))];
  if (!queryTerms.length || !chunks.length) return [];
  const notationTerms = new Set(extractNotationTokens(question));
  const docs = chunks.map((chunk) => {
    const tokens = tokenizeRetrieval(chunk.text, false);
    const freq = new Map<string, number>();
    for (const token of tokens) freq.set(token, (freq.get(token) ?? 0) + 1);
    const titleTerms = new Set(tokenizeRetrieval(chunk.name, false));
    return { chunk, freq, length: Math.max(1, tokens.length), titleTerms };
  });
  const avgLength = docs.reduce((sum, doc) => sum + doc.length, 0) / docs.length;
  const df = new Map<string, number>();
  for (const term of queryTerms) {
    let count = 0;
    for (const doc of docs) if (doc.freq.has(term) || doc.titleTerms.has(term)) count++;
    df.set(term, count);
  }
  const k1 = 1.2;
  const b = 0.75;
  const scored: { chunk: RetrievalChunk; score: number }[] = [];
  for (const doc of docs) {
    let score = 0;
    for (const term of queryTerms) {
      const count = df.get(term) ?? 0;
      if (!count) continue;
      const idf = Math.log(1 + (docs.length - count + 0.5) / (count + 0.5));
      const tf = doc.freq.get(term) ?? 0;
      if (tf > 0) {
        const bm25 = (tf * (k1 + 1)) / (tf + k1 * (1 - b + (b * doc.length) / avgLength));
        score += idf * bm25 * (notationTerms.has(term) ? 1.5 : 1);
      }
      if (doc.titleTerms.has(term)) score += idf * 0.6;
    }
    if (score > 0) scored.push({ chunk: doc.chunk, score });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit);
}

function chunkKey(chunk: RetrievalChunk) {
  return `${chunk.source_kind}:${chunk.source_id}:${chunk.chunk_index}`;
}

export function fuseAndRerankPassages({
  chunks,
  question,
  queryVector,
  chunkVectors,
  limit = 8,
}: {
  chunks: readonly RetrievalChunk[];
  question: string;
  queryVector?: ArrayLike<number>;
  chunkVectors?: ReadonlyMap<string, ArrayLike<number>>;
  limit?: number;
}): Passage[] {
  if (!chunks.length || limit <= 0) return [];
  const lexical = rankLexicalChunks(chunks, question, Math.max(16, limit * 2));
  const semantic: { chunk: RetrievalChunk; score: number }[] = [];
  if (queryVector && chunkVectors && chunkVectors.size > 0) {
    for (const chunk of chunks) {
      const vector = chunkVectors.get(chunkKey(chunk));
      if (!vector) continue;
      const score = cosineSimilarity(queryVector, vector);
      if (score >= semanticThreshold) semantic.push({ chunk, score });
    }
    semantic.sort((a, b) => b.score - a.score);
  }
  const lexicalRank = new Map<string, number>();
  lexical.forEach(({ chunk }, index) => lexicalRank.set(chunkKey(chunk), index));
  const semanticRank = new Map<string, { rank: number; score: number }>();
  semantic.slice(0, Math.max(24, limit * 3)).forEach(({ chunk, score }, index) => {
    semanticRank.set(chunkKey(chunk), { rank: index, score });
  });

  const candidates = new Map<string, { chunk: RetrievalChunk; score: number }>();
  const queryFolded = foldText(question).trim();
  const queryNotation = extractNotationTokens(question);

  for (const list of [lexical.map((x) => x.chunk), semantic.slice(0, Math.max(24, limit * 3)).map((x) => x.chunk)]) {
    for (const chunk of list) {
      const key = chunkKey(chunk);
      if (candidates.has(key)) continue;
      const lRank = lexicalRank.get(key);
      const sEntry = semanticRank.get(key);
      let score = 0;
      if (lRank !== undefined) score += 1 / (rrfOffset + lRank + 1);
      if (sEntry !== undefined) score += 1 / (rrfOffset + sEntry.rank + 1);
      // Cross-signal reranking boosts: agreement, notation precision, and semantic strength.
      if (lRank !== undefined && sEntry !== undefined) score += 0.008;
      if (sEntry !== undefined) score += sEntry.score * 0.005;
      if (queryNotation.length && chunk.has_notation) {
        const chunkNotation = new Set(extractNotationTokens(chunk.text));
        const matched = queryNotation.filter((token) => chunkNotation.has(token)).length;
        if (matched > 0) score += 0.004 * (matched / queryNotation.length);
      }
      if (queryFolded.length >= 6 && foldText(chunk.text).includes(queryFolded)) score += 0.006;
      candidates.set(key, { chunk, score });
    }
  }

  const ordered = [...candidates.values()].sort((a, b) => b.score - a.score);
  // Prefer page diversity (at most 2 chunks per page first), then backfill if fewer than limit remain.
  const perPage = new Map<string, number>();
  const selected: RetrievalChunk[] = [];
  const overflow: RetrievalChunk[] = [];
  for (const { chunk } of ordered) {
    const pageKey = `${chunk.source_kind}:${chunk.source_id}:${chunk.page ?? "null"}`;
    const count = perPage.get(pageKey) ?? 0;
    if (count >= 2) {
      overflow.push(chunk);
      continue;
    }
    perPage.set(pageKey, count + 1);
    selected.push(chunk);
    if (selected.length === limit) break;
  }
  for (const chunk of overflow) {
    if (selected.length === limit) break;
    selected.push(chunk);
  }
  return selected.map((chunk, index) => ({
    id: String(index + 1),
    material_id: chunk.material_id,
    name: chunk.name,
    source_url: chunk.source_url,
    page: chunk.page,
    ...(chunk.ocr ? { ocr: true } : {}),
    text: chunk.text,
  }));
}
