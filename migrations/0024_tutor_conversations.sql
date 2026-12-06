-- Persistent module-scoped personal AI tutor conversations and grounded turn history.

CREATE TABLE tutor_conversations (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  language TEXT NOT NULL CHECK (language IN ('en', 'de', 'vi')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX tutor_conversations_user_course
  ON tutor_conversations(user_id, course_id, updated_at DESC, id);

CREATE TABLE tutor_messages (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL REFERENCES tutor_conversations(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('student', 'tutor')),
  mode TEXT NOT NULL CHECK (mode IN ('explain', 'hint', 'next_hint', 'worked', 'feedback')),
  content TEXT NOT NULL,
  citations TEXT NOT NULL DEFAULT '[]',
  supported INTEGER NOT NULL DEFAULT 1 CHECK (supported IN (0, 1)),
  has_image INTEGER NOT NULL DEFAULT 0 CHECK (has_image IN (0, 1)),
  provider TEXT NOT NULL DEFAULT 'local' CHECK (provider IN ('local', 'external')),
  created_at TEXT NOT NULL
);

CREATE INDEX tutor_messages_conversation
  ON tutor_messages(conversation_id, created_at, id);
