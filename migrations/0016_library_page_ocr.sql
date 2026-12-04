ALTER TABLE library_page_translations ADD COLUMN source_ocr INTEGER NOT NULL DEFAULT 0 CHECK(source_ocr IN (0,1));

CREATE TABLE library_page_ocr (
  revision_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  page INTEGER NOT NULL CHECK(page BETWEEN 1 AND 200),
  text TEXT NOT NULL DEFAULT '' CHECK(length(text)<=6000),
  partial INTEGER NOT NULL DEFAULT 0 CHECK(partial IN (0,1)),
  attempt_token TEXT,
  lease_until INTEGER,
  PRIMARY KEY(revision_id,page),
  FOREIGN KEY(revision_id,user_id) REFERENCES library_revisions(id,user_id) ON DELETE CASCADE,
  CHECK(
    (attempt_token IS NOT NULL AND lease_until IS NOT NULL AND text='' AND partial=0)
    OR (attempt_token IS NULL AND lease_until IS NULL AND length(text)>0)
  )
) STRICT;

CREATE INDEX library_page_ocr_user_lease ON library_page_ocr(user_id,lease_until);
CREATE INDEX library_page_ocr_lease ON library_page_ocr(lease_until) WHERE lease_until IS NOT NULL;
