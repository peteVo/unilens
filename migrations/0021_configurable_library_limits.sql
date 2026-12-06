-- Configurable workspace capacity bounds; defaults preserve existing web/D1 limits.
CREATE TABLE workspace_limits (
  id INTEGER PRIMARY KEY CHECK(id=1),
  library_account_bytes INTEGER NOT NULL DEFAULT 100000000 CHECK(library_account_bytes BETWEEN 10000000 AND 8589934592),
  library_max_revisions INTEGER NOT NULL DEFAULT 500 CHECK(library_max_revisions BETWEEN 100 AND 10000),
  library_text_account_bytes INTEGER NOT NULL DEFAULT 5000000 CHECK(library_text_account_bytes BETWEEN 5000000 AND 536870912)
) STRICT;

INSERT INTO workspace_limits(id) VALUES (1);

DROP TRIGGER library_revision_capacity;
CREATE TRIGGER library_revision_capacity BEFORE INSERT ON library_revisions
WHEN (SELECT COALESCE(SUM(byte_length),0) FROM library_revisions WHERE user_id=NEW.user_id)+NEW.byte_length>
    COALESCE((SELECT library_account_bytes FROM workspace_limits WHERE id=1),100000000)
  OR (SELECT COUNT(*) FROM library_revisions WHERE user_id=NEW.user_id)>=
    COALESCE((SELECT library_max_revisions FROM workspace_limits WHERE id=1),500)
  OR (SELECT COUNT(*) FROM library_revisions WHERE user_id=NEW.user_id AND state='uploading')>=10
BEGIN
  SELECT RAISE(ABORT,'library_capacity');
END;

DROP TRIGGER library_revision_text_capacity;
CREATE TRIGGER library_revision_text_capacity BEFORE INSERT ON library_revision_text
WHEN (
  SELECT COALESCE(SUM(length(CAST(t.pages AS BLOB))),0)
  FROM library_revision_text t JOIN library_revisions r ON r.id=t.revision_id
  WHERE r.user_id=(SELECT user_id FROM library_revisions WHERE id=NEW.revision_id)
    AND t.revision_id<>NEW.revision_id
)+length(CAST(NEW.pages AS BLOB))>
  COALESCE((SELECT library_text_account_bytes FROM workspace_limits WHERE id=1),5000000)
BEGIN
  SELECT RAISE(ABORT,'library_text_capacity');
END;

DROP TRIGGER library_revision_text_update_capacity;
CREATE TRIGGER library_revision_text_update_capacity BEFORE UPDATE ON library_revision_text
WHEN (
  SELECT COALESCE(SUM(length(CAST(t.pages AS BLOB))),0)
  FROM library_revision_text t JOIN library_revisions r ON r.id=t.revision_id
  WHERE r.user_id=(SELECT user_id FROM library_revisions WHERE id=NEW.revision_id)
    AND t.revision_id<>OLD.revision_id
)+length(CAST(NEW.pages AS BLOB))>
  COALESCE((SELECT library_text_account_bytes FROM workspace_limits WHERE id=1),5000000)
BEGIN
  SELECT RAISE(ABORT,'library_text_capacity');
END;
