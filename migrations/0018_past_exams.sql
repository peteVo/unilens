CREATE TABLE past_exams (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  course_id TEXT NOT NULL,
  document_id TEXT NOT NULL CHECK(length(document_id) BETWEEN 1 AND 100),
  revision_id TEXT NOT NULL CHECK(length(revision_id) BETWEEN 1 AND 100),
  page INTEGER NOT NULL CHECK(page BETWEEN 1 AND 200),
  source_name TEXT NOT NULL CHECK(length(source_name) BETWEEN 1 AND 250),
  source_url TEXT NOT NULL CHECK(length(source_url)<=4000),
  sha256 TEXT NOT NULL CHECK(length(sha256)=64 AND sha256 NOT GLOB '*[^0-9a-f]*'),
  title TEXT NOT NULL CHECK(length(title) BETWEEN 1 AND 160),
  sitting_day TEXT CHECK(sitting_day IS NULL OR length(sitting_day)=10),
  provenance_note TEXT NOT NULL CHECK(length(provenance_note)<=500),
  archived INTEGER NOT NULL DEFAULT 0 CHECK(archived IN (0,1)),
  version INTEGER NOT NULL DEFAULT 1 CHECK(version>0),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(user_id,course_id,revision_id),
  FOREIGN KEY(course_id,user_id) REFERENCES courses(id,user_id) ON DELETE CASCADE
) STRICT;

-- Keep the source IDs and fingerprint after the Library original is removed.
CREATE INDEX past_exams_course ON past_exams(user_id,course_id,archived,sitting_day DESC,created_at DESC,id);
