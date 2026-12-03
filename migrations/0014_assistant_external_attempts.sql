CREATE TABLE assistant_external_attempts (
  ticket_id TEXT PRIMARY KEY NOT NULL CHECK(length(ticket_id)=36),
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  attempted_at INTEGER NOT NULL CHECK(attempted_at>=0)
) STRICT;

CREATE INDEX assistant_external_attempts_user_time
  ON assistant_external_attempts(user_id,attempted_at);
CREATE INDEX assistant_external_attempts_time
  ON assistant_external_attempts(attempted_at);
