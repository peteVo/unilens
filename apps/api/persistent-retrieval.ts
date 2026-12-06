import type { Material, Passage } from "../../packages/core/materials";
import type { PassageEmbedding } from "../../packages/core/semantic-retrieval";
import {
  chunkMaterials,
  decodeFloat32Vector,
  encodeFloat32Vector,
  fuseAndRerankPassages,
  type RetrievalChunk,
} from "../../packages/core/retrieval";
import { hash } from "./security";

const embedBatchSize = 16;
const dbBatchSize = 40;

type PersistedEmbeddingRow = {
  source_id: string;
  chunk_index: number;
  chunk_hash: string;
  dimensions: number;
  vector: Uint8Array | number[];
};

function rowKey(sourceId: string, chunkIndex: number) {
  return `${sourceId}:${chunkIndex}`;
}

function vectorKey(chunk: RetrievalChunk) {
  return `${chunk.source_kind}:${chunk.source_id}:${chunk.chunk_index}`;
}

async function computeChunkHash(chunk: RetrievalChunk) {
  return hash(JSON.stringify([chunk.name, chunk.page, chunk.ocr ? 1 : 0, chunk.text]));
}

async function runBatches(db: D1Database, statements: D1PreparedStatement[], signal?: AbortSignal) {
  for (let offset = 0; offset < statements.length; offset += dbBatchSize) {
    signal?.throwIfAborted();
    await db.batch(statements.slice(offset, offset + dbBatchSize));
  }
}

function isValidVector(vector: readonly number[] | undefined, expectedLength?: number) {
  if (!vector?.length) return false;
  if (expectedLength !== undefined && vector.length !== expectedLength) return false;
  return vector.every((value) => Number.isFinite(value));
}

export type PersistentRetrievalStats = {
  totalChunks: number;
  reusedChunks: number;
  embeddedChunks: number;
  deletedStale: number;
  embedCalls: number;
};

/**
 * Retrieve module-scoped passages using BM25 + notation lexical ranking and,
 * when an embedding model is configured, persistent model-versioned float32 embeddings
 * stored in SQLite with incremental rebuild and hybrid RRF reranking.
 */
export async function retrieveModulePassages({
  db,
  user,
  courseId,
  materials,
  question,
  model,
  embed,
  signal,
  maxNewChunks = 64,
  onStats,
}: {
  db: D1Database;
  user: string;
  courseId: string;
  materials: Material[];
  question: string;
  model?: string;
  embed?: PassageEmbedding;
  signal?: AbortSignal;
  maxNewChunks?: number;
  onStats?: (stats: PersistentRetrievalStats) => void;
}): Promise<Passage[]> {
  signal?.throwIfAborted();
  const chunks = chunkMaterials(materials);
  if (!chunks.length) {
    onStats?.({ totalChunks: 0, reusedChunks: 0, embeddedChunks: 0, deletedStale: 0, embedCalls: 0 });
    return [];
  }
  if (!model || !embed) {
    onStats?.({ totalChunks: chunks.length, reusedChunks: 0, embeddedChunks: 0, deletedStale: 0, embedCalls: 0 });
    return fuseAndRerankPassages({ chunks, question });
  }

  const chunkHashes = await Promise.all(chunks.map(computeChunkHash));
  const currentByKey = new Map<string, { chunk: RetrievalChunk; chunkHash: string }>();
  chunks.forEach((chunk, index) => {
    currentByKey.set(rowKey(chunk.source_id, chunk.chunk_index), {
      chunk,
      chunkHash: chunkHashes[index],
    });
  });

  const existing = await db.prepare(
    `SELECT source_id,chunk_index,chunk_hash,dimensions,vector
     FROM retrieval_embeddings
     WHERE user_id=? AND course_id=? AND model=? AND source_kind='material'`,
  ).bind(user, courseId, model).all<PersistedEmbeddingRow>();

  const stale: { source_id: string; chunk_index: number }[] = [];
  const cachedEntries = new Map<string, { chunk: RetrievalChunk; chunkHash: string; vector: Float32Array }>();
  for (const row of existing.results) {
    const key = rowKey(row.source_id, row.chunk_index);
    const current = currentByKey.get(key);
    if (!current || current.chunkHash !== row.chunk_hash) {
      stale.push({ source_id: row.source_id, chunk_index: row.chunk_index });
      continue;
    }
    try {
      const decoded = decodeFloat32Vector(row.vector);
      if (decoded.length === row.dimensions) {
        cachedEntries.set(vectorKey(current.chunk), { ...current, vector: decoded });
      } else {
        stale.push({ source_id: row.source_id, chunk_index: row.chunk_index });
      }
    } catch {
      stale.push({ source_id: row.source_id, chunk_index: row.chunk_index });
    }
  }

  const missing: { chunk: RetrievalChunk; chunkHash: string }[] = [];
  chunks.forEach((chunk, index) => {
    if (!cachedEntries.has(vectorKey(chunk)) && missing.length < maxNewChunks) {
      missing.push({ chunk, chunkHash: chunkHashes[index] });
    }
  });

  let embedCalls = 0;
  const firstBatch = missing.slice(0, embedBatchSize);
  signal?.throwIfAborted();
  embedCalls++;
  const firstResult = await embed([question, ...firstBatch.map(({ chunk }) => chunk.embed_text)]);
  const [queryVector, ...firstVectors] = firstResult;
  if (!isValidVector(queryVector) || firstVectors.length !== firstBatch.length ||
      firstVectors.some((vector) => !isValidVector(vector, queryVector.length)))
    throw new Error("Embedding response does not match the candidate batch.");

  // Any cached entry whose persisted dimensionality differs from the active model must be purged and rebuilt.
  const activeVectors = new Map<string, ArrayLike<number>>();
  let reusedChunks = 0;
  for (const [key, entry] of cachedEntries) {
    if (entry.vector.length === queryVector.length) {
      activeVectors.set(key, entry.vector);
      reusedChunks++;
    } else {
      stale.push({ source_id: entry.chunk.source_id, chunk_index: entry.chunk.chunk_index });
      if (missing.length < maxNewChunks) {
        missing.push({ chunk: entry.chunk, chunkHash: entry.chunkHash });
      }
    }
  }

  const newlyEmbedded: { chunk: RetrievalChunk; chunkHash: string; vector: number[] }[] = [];
  firstBatch.forEach((entry, index) => {
    newlyEmbedded.push({ ...entry, vector: firstVectors[index] });
  });

  for (let offset = firstBatch.length; offset < missing.length; offset += embedBatchSize) {
    signal?.throwIfAborted();
    const batch = missing.slice(offset, offset + embedBatchSize);
    embedCalls++;
    const vectors = await embed(batch.map(({ chunk }) => chunk.embed_text));
    if (vectors.length !== batch.length || vectors.some((vector) => !isValidVector(vector, queryVector.length)))
      throw new Error("Embedding response does not match the candidate batch.");
    batch.forEach((entry, index) => {
      newlyEmbedded.push({ ...entry, vector: vectors[index] });
    });
  }

  const now = new Date().toISOString();
  const writes: D1PreparedStatement[] = [];
  for (const row of stale) {
    writes.push(
      db.prepare(
        `DELETE FROM retrieval_embeddings
         WHERE user_id=? AND course_id=? AND source_kind='material' AND source_id=? AND model=? AND chunk_index=?`,
      ).bind(user, courseId, row.source_id, model, row.chunk_index),
    );
  }
  for (const { chunk, chunkHash, vector } of newlyEmbedded) {
    const encoded = encodeFloat32Vector(vector);
    activeVectors.set(vectorKey(chunk), decodeFloat32Vector(encoded));
    writes.push(
      db.prepare(
        `INSERT INTO retrieval_embeddings
          (user_id,course_id,source_kind,source_id,model,chunk_index,page,chunk_hash,chunk_text,ocr,dimensions,vector,updated_at)
         VALUES (?,?,'material',?,?,?,?,?,?,?,?,?,?)
         ON CONFLICT(user_id,course_id,source_kind,source_id,model,chunk_index)
         DO UPDATE SET page=excluded.page,chunk_hash=excluded.chunk_hash,chunk_text=excluded.chunk_text,
           ocr=excluded.ocr,dimensions=excluded.dimensions,vector=excluded.vector,updated_at=excluded.updated_at`,
      ).bind(
        user, courseId, chunk.source_id, model, chunk.chunk_index, chunk.page,
        chunkHash, chunk.text, chunk.ocr ? 1 : 0, vector.length, encoded, now,
      ),
    );
  }
  if (writes.length) {
    signal?.throwIfAborted();
    await runBatches(db, writes, signal);
  }

  onStats?.({
    totalChunks: chunks.length,
    reusedChunks,
    embeddedChunks: newlyEmbedded.length,
    deletedStale: stale.length,
    embedCalls,
  });

  return fuseAndRerankPassages({
    chunks,
    question,
    queryVector,
    chunkVectors: activeVectors,
  });
}
