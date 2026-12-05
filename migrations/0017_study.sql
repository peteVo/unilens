CREATE TABLE study_cards (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  course_id TEXT NOT NULL,
  source TEXT NOT NULL CHECK(length(CAST(source AS BLOB))<=8192 AND json_valid(source) AND json_type(source)='object'),
  content TEXT NOT NULL CHECK(length(CAST(content AS BLOB))<=32768 AND json_valid(content) AND json_type(content)='object'),
  box INTEGER NOT NULL DEFAULT 0 CHECK(box BETWEEN 0 AND 5),
  due_day TEXT NOT NULL CHECK(length(due_day)=10),
  version INTEGER NOT NULL DEFAULT 1 CHECK(version>0),
  content_version INTEGER NOT NULL DEFAULT 1 CHECK(content_version BETWEEN 1 AND version),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  archived INTEGER NOT NULL DEFAULT 0 CHECK(archived IN (0,1)),
  UNIQUE(id,user_id,course_id),
  FOREIGN KEY(course_id,user_id) REFERENCES courses(id,user_id) ON DELETE CASCADE
) STRICT;

CREATE INDEX study_cards_course ON study_cards(user_id,course_id,archived,due_day,id);

CREATE TABLE study_reviews (
  id TEXT NOT NULL,
  card_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  course_id TEXT NOT NULL,
  expected_version INTEGER NOT NULL CHECK(expected_version>0),
  outcome TEXT NOT NULL CHECK(outcome IN ('remembered','again')),
  choice INTEGER CHECK(choice BETWEEN 0 AND 3),
  reviewed_at TEXT NOT NULL,
  review_day TEXT NOT NULL CHECK(length(review_day)=10),
  due_day TEXT NOT NULL CHECK(length(due_day)=10 AND due_day>review_day),
  box INTEGER NOT NULL CHECK(box BETWEEN 0 AND 5),
  interval_days INTEGER NOT NULL CHECK(interval_days IN (1,3,7,14,30)),
  PRIMARY KEY(id,user_id),
  UNIQUE(card_id,expected_version),
  FOREIGN KEY(card_id,user_id,course_id) REFERENCES study_cards(id,user_id,course_id) ON DELETE CASCADE
) STRICT;

CREATE INDEX study_reviews_latest ON study_reviews(card_id,user_id,reviewed_at DESC,expected_version DESC,id DESC);

-- A review insert and its schedule update commit together, including across simultaneous requests.
CREATE TRIGGER study_review_schedule AFTER INSERT ON study_reviews
BEGIN
  UPDATE study_cards
  SET box=NEW.box,due_day=NEW.due_day,version=version+1,updated_at=NEW.reviewed_at
  WHERE id=NEW.card_id AND user_id=NEW.user_id AND course_id=NEW.course_id AND version=NEW.expected_version;
END;
