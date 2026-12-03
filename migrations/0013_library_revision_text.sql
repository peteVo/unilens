CREATE TABLE library_revision_text (
  revision_id TEXT PRIMARY KEY NOT NULL REFERENCES library_revisions(id) ON DELETE CASCADE,
  pages TEXT NOT NULL CHECK(json_valid(pages) AND json_type(pages)='array'
    AND json_array_length(pages)<=200 AND length(CAST(pages AS BLOB))<=1800000),
  partial INTEGER NOT NULL CHECK(partial IN (0,1))
) STRICT;

-- A replacement excludes its own previous bytes. The trigger runs within the write
-- transaction so simultaneous indexing cannot exceed the account's limit.
CREATE TRIGGER library_revision_text_capacity BEFORE INSERT ON library_revision_text
WHEN (
  SELECT COALESCE(SUM(length(CAST(t.pages AS BLOB))),0)
  FROM library_revision_text t JOIN library_revisions r ON r.id=t.revision_id
  WHERE r.user_id=(SELECT user_id FROM library_revisions WHERE id=NEW.revision_id)
    AND t.revision_id<>NEW.revision_id
)+length(CAST(NEW.pages AS BLOB))>5000000
BEGIN
  SELECT RAISE(ABORT,'library_text_capacity');
END;

CREATE TRIGGER library_revision_text_update_capacity BEFORE UPDATE ON library_revision_text
WHEN (
  SELECT COALESCE(SUM(length(CAST(t.pages AS BLOB))),0)
  FROM library_revision_text t JOIN library_revisions r ON r.id=t.revision_id
  WHERE r.user_id=(SELECT user_id FROM library_revisions WHERE id=NEW.revision_id)
    AND t.revision_id<>OLD.revision_id
)+length(CAST(NEW.pages AS BLOB))>5000000
BEGIN
  SELECT RAISE(ABORT,'library_text_capacity');
END;
