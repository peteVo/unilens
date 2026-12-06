-- Consent-gated, read-only university integration connectors with encrypted credentials and revocation.

CREATE TABLE university_connectors (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  institution_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('ics_calendar', 'local_folder', 'moodle_api')),
  label TEXT NOT NULL,
  endpoint_enc TEXT,
  scopes TEXT NOT NULL DEFAULT '[]',
  consent_given_at TEXT NOT NULL,
  revoked_at TEXT,
  last_sync_at TEXT,
  last_status TEXT NOT NULL DEFAULT 'never_checked' CHECK (last_status IN ('never_checked', 'ok', 'partial', 'error', 'revoked')),
  last_note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX university_connectors_user
  ON university_connectors(user_id, created_at DESC, id);
