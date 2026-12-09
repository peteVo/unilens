-- An explicit course-level marker only: no cascades, relinking, automatic archival or view filtering.
ALTER TABLE courses ADD COLUMN archived_at TEXT;
