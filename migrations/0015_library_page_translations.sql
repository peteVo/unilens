CREATE UNIQUE INDEX library_revisions_id_user ON library_revisions(id,user_id);

CREATE TABLE library_page_translations (
  revision_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  page INTEGER NOT NULL CHECK(page BETWEEN 1 AND 200),
  source_language TEXT NOT NULL CHECK(source_language IN ('en','de','vi')),
  target_language TEXT NOT NULL CHECK(target_language IN ('en','de','vi') AND target_language<>source_language),
  source_hash TEXT NOT NULL CHECK(length(source_hash)=64 AND source_hash NOT GLOB '*[^0-9a-f]*'),
  status TEXT NOT NULL CHECK(status IN ('running','ready','failed')),
  attempt_token TEXT,
  lease_until INTEGER,
  text TEXT NOT NULL DEFAULT '' CHECK(length(text)<=16000),
  partial INTEGER NOT NULL DEFAULT 0 CHECK(partial IN (0,1)),
  preserved INTEGER NOT NULL DEFAULT 0 CHECK(preserved IN (0,1)),
  uncertain INTEGER NOT NULL DEFAULT 0 CHECK(uncertain IN (0,1)),
  PRIMARY KEY(revision_id,page,source_language,target_language),
  FOREIGN KEY(revision_id,user_id) REFERENCES library_revisions(id,user_id) ON DELETE CASCADE,
  CHECK(
    (status='running' AND attempt_token IS NOT NULL AND lease_until IS NOT NULL AND text='')
    OR (status='ready' AND attempt_token IS NULL AND lease_until IS NULL AND length(text)>0)
    OR (status='failed' AND attempt_token IS NULL AND lease_until IS NULL AND text='')
  )
) STRICT;

CREATE INDEX library_page_translations_user_lease ON library_page_translations(user_id,lease_until);
