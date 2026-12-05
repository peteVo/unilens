-- SQLite stores the old relation uniqueness rule in a table constraint.
-- Rebuild the table to key each endpoint by module and preserve the original rows.
CREATE TABLE study_relations_with_provenance (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  course_id TEXT NOT NULL,
  target_course_id TEXT NOT NULL,
  from_topic TEXT NOT NULL CHECK(length(from_topic) BETWEEN 1 AND 80),
  to_topic TEXT NOT NULL CHECK(length(to_topic) BETWEEN 1 AND 80),
  kind TEXT NOT NULL CHECK(kind IN ('prerequisite','related')),
  confidence TEXT NOT NULL CHECK(confidence IN ('high','medium','low')),
  source_card_id TEXT NOT NULL,
  source TEXT NOT NULL CHECK(length(CAST(source AS BLOB))<=8192 AND json_valid(source) AND json_type(source)='object'),
  source_prompt TEXT NOT NULL CHECK(length(source_prompt) BETWEEN 1 AND 1500),
  source_topic TEXT NOT NULL CHECK(length(source_topic) BETWEEN 1 AND 80),
  version INTEGER NOT NULL DEFAULT 1 CHECK(version>0),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK(course_id <> target_course_id OR from_topic <> to_topic),
  UNIQUE(user_id,course_id,target_course_id,from_topic,to_topic,kind),
  UNIQUE(id,user_id,course_id),
  FOREIGN KEY(course_id,user_id) REFERENCES courses(id,user_id) ON DELETE CASCADE,
  FOREIGN KEY(target_course_id,user_id) REFERENCES courses(id,user_id) ON DELETE CASCADE,
  FOREIGN KEY(source_card_id,user_id,course_id) REFERENCES study_cards(id,user_id,course_id) ON DELETE CASCADE
) STRICT;

INSERT INTO study_relations_with_provenance(
  id,user_id,course_id,target_course_id,from_topic,to_topic,kind,confidence,source_card_id,
  source,source_prompt,source_topic,version,created_at,updated_at
)
SELECT r.id,r.user_id,r.course_id,r.course_id,r.from_topic,r.to_topic,r.kind,r.confidence,r.source_card_id,
  c.source,json_extract(c.content,'$.prompt'),json_extract(c.content,'$.topic'),r.version,r.created_at,r.updated_at
FROM study_relations r LEFT JOIN study_cards c
  ON c.id=r.source_card_id AND c.user_id=r.user_id AND c.course_id=r.course_id;

DROP TABLE study_relations;
ALTER TABLE study_relations_with_provenance RENAME TO study_relations;

CREATE INDEX study_relations_course ON study_relations(user_id,course_id,from_topic,to_topic,id);

CREATE TRIGGER study_relation_capacity BEFORE INSERT ON study_relations
WHEN (SELECT COUNT(*) FROM study_relations WHERE user_id=NEW.user_id)>=200
BEGIN
  SELECT RAISE(ABORT,'relation_capacity');
END;
