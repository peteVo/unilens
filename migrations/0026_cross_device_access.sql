-- Opt-in private cross-device paired tokens (desktop authoritative) and notification dedupe state.

CREATE TABLE paired_devices (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  device_name TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  scope TEXT NOT NULL CHECK (scope IN ('read_only', 'sync_readonly_alerts')),
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  last_seen_at TEXT,
  revoked_at TEXT
);

CREATE INDEX paired_devices_user
  ON paired_devices(user_id, created_at DESC, id);

CREATE TABLE device_sync_acks (
  device_id TEXT NOT NULL REFERENCES paired_devices(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  dedupe_key TEXT NOT NULL,
  acked_at TEXT NOT NULL,
  PRIMARY KEY (device_id, dedupe_key)
);

CREATE INDEX device_sync_acks_device_time
  ON device_sync_acks(device_id, acked_at DESC);
