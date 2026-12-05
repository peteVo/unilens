CREATE TABLE study_relations (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  course_id TEXT NOT NULL,
  from_topic TEXT NOT NULL CHECK(length(from_topic) BETWEEN 1 AND 80),
  to_topic TEXT NOT NULL CHECK(length(to_topic) BETWEEN 1 AND 80),
  kind TEXT NOT NULL CHECK(kind IN ('prerequisite','related')),
  confidence TEXT NOT NULL CHECK(confidence IN ('high','medium','low')),
  source_card_id TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1 CHECK(version>0),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK(from_topic <> to_topic),
  UNIQUE(user_id,course_id,from_topic,to_topic,kind),
  UNIQUE(id,user_id,course_id),
  FOREIGN KEY(course_id,user_id) REFERENCES courses(id,user_id) ON DELETE CASCADE,
  FOREIGN KEY(source_card_id,user_id,course_id) REFERENCES study_cards(id,user_id,course_id) ON DELETE CASCADE
) STRICT;

CREATE INDEX study_relations_course ON study_relations(user_id,course_id,from_topic,to_topic,id);

CREATE TRIGGER study_relation_capacity BEFORE INSERT ON study_relations
WHEN (SELECT COUNT(*) FROM study_relations WHERE user_id=NEW.user_id)>=200
BEGIN
  SELECT RAISE(ABORT,'relation_capacity');
END;
