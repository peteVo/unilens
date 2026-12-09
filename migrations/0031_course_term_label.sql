-- Optional owner-entered display metadata. Existing and automatically imported courses stay ungrouped.
ALTER TABLE courses ADD COLUMN term_label TEXT
  CHECK (term_label IS NULL OR (typeof(term_label)='text' AND length(term_label) BETWEEN 1 AND 64));
