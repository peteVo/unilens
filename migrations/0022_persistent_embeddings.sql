-- Persistent model-versioned passage embeddings for module-scoped hybrid retrieval.
CREATE TABLE retrieval_embeddings (
  user_id TEXT NOT NULL,
  course_id TEXT NOT NULL,
  source_kind TEXT NOT NULL CHECK(source_kind IN ('material','revision')),
  source_id TEXT NOT NULL CHECK(length(source_id) BETWEEN 1 AND 100),
  model TEXT NOT NULL CHECK(length(model) BETWEEN 1 AND 120),
  chunk_index INTEGER NOT NULL CHECK(chunk_index >= 0),
  page INTEGER CHECK(page IS NULL OR page BETWEEN 1 AND 2000),
  chunk_hash TEXT NOT NULL CHECK(length(chunk_hash)=64 AND chunk_hash NOT GLOB '*[^0-9a-f]*'),
  chunk_text TEXT NOT NULL CHECK(length(chunk_text) BETWEEN 1 AND 2000),
  ocr INTEGER NOT NULL DEFAULT 0 CHECK(ocr IN (0,1)),
  dimensions INTEGER NOT NULL CHECK(dimensions BETWEEN 1 AND 4096),
  vector BLOB NOT NULL CHECK(length(vector)=dimensions*4),
  updated_at TEXT NOT NULL,
  PRIMARY KEY(user_id,course_id,source_kind,source_id,model,chunk_index),
  FOREIGN KEY(course_id,user_id) REFERENCES courses(id,user_id) ON DELETE CASCADE
) STRICT;

CREATE INDEX retrieval_embeddings_lookup
  ON retrieval_embeddings(user_id,course_id,model,source_kind,source_id);
