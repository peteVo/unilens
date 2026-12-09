-- Per-workspace monotonic sequence for paging private device change records.
-- Do not infer progress from wall-clock timestamps or reuse a sequence after deletion.
CREATE TABLE device_change_counters (
  user_id TEXT PRIMARY KEY NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  latest INTEGER NOT NULL CHECK (latest > 0)
);

CREATE TABLE device_change_order (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  seq INTEGER NOT NULL CHECK (seq > 0),
  change_id TEXT NOT NULL UNIQUE REFERENCES changes(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, seq)
) WITHOUT ROWID;

INSERT INTO device_change_order(user_id,seq,change_id)
SELECT user_id, ROW_NUMBER() OVER (PARTITION BY user_id ORDER BY created_at,id), id
FROM changes;

INSERT INTO device_change_counters(user_id,latest)
SELECT user_id,MAX(seq) FROM device_change_order GROUP BY user_id;

CREATE TRIGGER device_change_append AFTER INSERT ON changes
BEGIN
  INSERT INTO device_change_counters(user_id,latest) VALUES (NEW.user_id,1)
  ON CONFLICT(user_id) DO UPDATE SET latest=latest+1;
  INSERT INTO device_change_order(user_id,seq,change_id)
  SELECT NEW.user_id,latest,NEW.id FROM device_change_counters WHERE user_id=NEW.user_id;
END;
