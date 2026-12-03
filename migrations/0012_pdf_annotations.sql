CREATE TABLE library_annotations (
  id TEXT PRIMARY KEY NOT NULL,
  revision_id TEXT NOT NULL REFERENCES library_revisions(id) ON DELETE CASCADE,
  page INTEGER NOT NULL CHECK(page BETWEEN 1 AND 200),
  note TEXT NOT NULL CHECK(length(note) BETWEEN 1 AND 4000),
  quote TEXT NOT NULL DEFAULT '' CHECK(length(quote)<=4000),
  region TEXT CHECK(region IS NULL OR (json_valid(region) AND json_type(region)='object')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

CREATE INDEX library_annotations_page ON library_annotations(revision_id,page,created_at,id);

CREATE TRIGGER library_annotation_capacity BEFORE INSERT ON library_annotations
WHEN (SELECT COUNT(*) FROM library_annotations WHERE revision_id=NEW.revision_id)>=200
  OR (
    SELECT COUNT(*)
    FROM library_annotations a JOIN library_revisions r ON r.id=a.revision_id
    WHERE r.user_id=(SELECT user_id FROM library_revisions WHERE id=NEW.revision_id)
  )>=2000
BEGIN
  SELECT RAISE(ABORT,'annotation_capacity');
END;
