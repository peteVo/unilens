CREATE UNIQUE INDEX courses_id_user ON courses(id,user_id);

CREATE TABLE library_documents (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  course_id TEXT NOT NULL,
  name TEXT NOT NULL,
  source_url TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  UNIQUE(id,user_id,course_id),
  FOREIGN KEY(course_id,user_id) REFERENCES courses(id,user_id) ON DELETE CASCADE
) STRICT;
CREATE INDEX library_documents_course ON library_documents(user_id,course_id);

CREATE TABLE library_revisions (
  id TEXT PRIMARY KEY NOT NULL,
  document_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  course_id TEXT NOT NULL,
  name TEXT NOT NULL,
  source_url TEXT NOT NULL DEFAULT '',
  sha256 TEXT NOT NULL CHECK(length(sha256)=64 AND sha256 NOT GLOB '*[^0-9a-f]*'),
  byte_length INTEGER NOT NULL CHECK(byte_length BETWEEN 1 AND 10000000),
  page_count INTEGER NOT NULL CHECK(page_count BETWEEN 1 AND 200),
  created_at TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'uploading' CHECK(state IN ('uploading','ready')),
  UNIQUE(user_id,course_id,sha256),
  FOREIGN KEY(document_id,user_id,course_id) REFERENCES library_documents(id,user_id,course_id) ON DELETE CASCADE
) STRICT;
CREATE INDEX library_revisions_document ON library_revisions(document_id,state,created_at,id);

CREATE TABLE library_parts (
  revision_id TEXT NOT NULL REFERENCES library_revisions(id) ON DELETE CASCADE,
  part_index INTEGER NOT NULL CHECK(part_index BETWEEN 0 AND 19),
  content BLOB NOT NULL CHECK(length(content) BETWEEN 1 AND 524288),
  PRIMARY KEY(revision_id,part_index)
) STRICT;

-- Reserve capacity at upload creation inside the same transaction as the document.
CREATE TRIGGER library_revision_capacity BEFORE INSERT ON library_revisions
WHEN (SELECT COALESCE(SUM(byte_length),0) FROM library_revisions WHERE user_id=NEW.user_id)+NEW.byte_length>100000000
  OR (SELECT COUNT(*) FROM library_revisions WHERE user_id=NEW.user_id)>=500
  OR (SELECT COUNT(*) FROM library_revisions WHERE user_id=NEW.user_id AND state='uploading')>=10
BEGIN
  SELECT RAISE(ABORT,'library_capacity');
END;
