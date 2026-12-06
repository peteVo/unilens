-- Module-scoped glossary and exact-unit translation memory for resumable whole-document translation.
CREATE TABLE translation_glossary (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  course_id TEXT NOT NULL,
  source_language TEXT NOT NULL CHECK(source_language IN ('en','de','vi')),
  target_language TEXT NOT NULL CHECK(target_language IN ('en','de','vi') AND target_language<>source_language),
  source_term TEXT NOT NULL CHECK(length(source_term) BETWEEN 1 AND 120),
  target_term TEXT NOT NULL CHECK(length(target_term) BETWEEN 1 AND 200),
  normalized_source TEXT NOT NULL CHECK(length(normalized_source) BETWEEN 1 AND 120),
  updated_at TEXT NOT NULL,
  UNIQUE(user_id,course_id,source_language,target_language,normalized_source),
  FOREIGN KEY(course_id,user_id) REFERENCES courses(id,user_id) ON DELETE CASCADE
) STRICT;

CREATE INDEX translation_glossary_lookup
  ON translation_glossary(user_id,course_id,source_language,target_language);

CREATE TABLE translation_memory (
  user_id TEXT NOT NULL,
  course_id TEXT NOT NULL,
  source_language TEXT NOT NULL CHECK(source_language IN ('en','de','vi')),
  target_language TEXT NOT NULL CHECK(target_language IN ('en','de','vi') AND target_language<>source_language),
  unit_hash TEXT NOT NULL CHECK(length(unit_hash)=64 AND unit_hash NOT GLOB '*[^0-9a-f]*'),
  source_text TEXT NOT NULL CHECK(length(source_text) BETWEEN 1 AND 1200),
  target_text TEXT NOT NULL CHECK(length(target_text) BETWEEN 1 AND 4000),
  uncertain INTEGER NOT NULL DEFAULT 0 CHECK(uncertain IN (0,1)),
  updated_at TEXT NOT NULL,
  PRIMARY KEY(user_id,course_id,source_language,target_language,unit_hash),
  FOREIGN KEY(course_id,user_id) REFERENCES courses(id,user_id) ON DELETE CASCADE
) STRICT;

CREATE INDEX translation_memory_lookup
  ON translation_memory(user_id,course_id,source_language,target_language,updated_at DESC);
