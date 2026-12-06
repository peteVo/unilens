import { Hono } from "hono";
import { berlinDay } from "../../packages/core/index";
import { studyCourseId } from "../../packages/core/study";
import {
  estimateTopicMastery,
  masteryMinimumCards,
  masteryWindowDays,
  type StudyMastery,
} from "../../packages/core/study-mastery";
import type { StudyOutcome } from "../../packages/core/study-schedule";

type Environment = { Bindings: { DB: D1Database }; Variables: { user: string } };
type LatestReview = { topic: string; review_day: string | null; outcome: StudyOutcome | null };

export const studyMasteryRoutes = new Hono<Environment>();

export async function loadCourseTopicMastery(
  db: D1Database,
  user: string,
  course: string,
  today = berlinDay(new Date()),
) {
  const { results } = await db.prepare(
    `SELECT json_extract(s.content,'$.topic') AS topic,r.review_day,r.outcome
       FROM study_cards s
       LEFT JOIN study_reviews r ON r.id=(
         SELECT v.id FROM study_reviews v
         WHERE v.card_id=s.id AND v.user_id=s.user_id AND v.course_id=s.course_id
           AND v.expected_version>=s.content_version
         ORDER BY v.reviewed_at DESC,v.expected_version DESC,v.id DESC LIMIT 1
       ) AND r.card_id=s.id AND r.user_id=s.user_id AND r.course_id=s.course_id
       WHERE s.user_id=? AND s.course_id=? AND s.archived=0
       ORDER BY s.created_at,s.id`,
  ).bind(user, course).all<LatestReview>();
  return estimateTopicMastery(results.map(({ topic, review_day, outcome }) => ({
    topic, archived: false, latest_review: review_day && outcome ? { review_day, outcome } : null,
  })), today);
}

studyMasteryRoutes.get("/mastery", async (c) => {
  const course = studyCourseId.parse(c.req.query("course_id"));
  const user = c.get("user");
  const db = c.env.DB;
  if (!(await db.prepare("SELECT id FROM courses WHERE id=? AND user_id=?").bind(course, user).first()))
    return c.json({ error: "Course not found." }, 404);
  const topics = await loadCourseTopicMastery(db, user, course);
  return c.json<StudyMastery>({ window_days: masteryWindowDays, minimum_cards: masteryMinimumCards, topics });
});
