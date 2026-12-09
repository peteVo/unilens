-- Desktop-only foreground delivery bookkeeping; never store notification text or email.
ALTER TABLE preferences ADD COLUMN desktop_reminder_since INTEGER;
CREATE TRIGGER desktop_reminder_disabled AFTER UPDATE OF reminders ON preferences
WHEN NEW.reminders = 0 AND OLD.reminders = 1 BEGIN
  UPDATE preferences SET desktop_reminder_since = NULL WHERE user_id = NEW.user_id;
END;
CREATE TABLE desktop_reminder_receipts (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  digest TEXT NOT NULL CHECK(length(digest) = 64),
  claim TEXT NOT NULL,
  expires_ms INTEGER NOT NULL,
  PRIMARY KEY (user_id, digest)
);
CREATE INDEX desktop_reminder_expiry ON desktop_reminder_receipts(user_id, expires_ms);
