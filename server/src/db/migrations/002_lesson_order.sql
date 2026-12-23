/*
 * A lesson opens only after the exercises of the lessons before it.
 *
 * Until now, any published free lesson could be read by anyone, and a paid one
 * by anyone with the entitlement. Now there is one more condition, checked by
 * the database like the others: every earlier published lesson of the same
 * course (same series, same language) has an exercise from this person that
 * meets its criteria. The exercise may have been done in either language,
 * because it is the same exercise.
 *
 * The first lesson of a course stays open to everyone, signed in or not.
 * Submitting needs a readable lesson (own_submissions_add), so nobody can
 * submit the exercise of a lesson they have not opened either.
 *
 * Also: an optional audio summary per lesson, served from the site itself.
 */

DROP POLICY readable_content ON lesson_contents;

CREATE POLICY readable_content ON lesson_contents FOR SELECT
  USING (EXISTS (
    SELECT 1 FROM lessons l
     WHERE l.id = lesson_contents.lesson_id
       AND l.locale = lesson_contents.locale
       AND l.status = 'published'
       AND (l.access = 'free' OR EXISTS (
             SELECT 1 FROM entitlements e
              WHERE e.user_id = km_current_user()
                AND e.product = l.product
                AND e.revoked_at IS NULL))
       AND NOT EXISTS (
             SELECT 1 FROM lessons earlier
              WHERE earlier.series = l.series
                AND earlier.locale = l.locale
                AND earlier.status = 'published'
                AND earlier.position < l.position
                AND NOT EXISTS (
                      SELECT 1 FROM submissions s
                       WHERE s.user_id = km_current_user()
                         AND s.lesson_id = earlier.id
                         AND s.meets_criteria))));

ALTER TABLE lessons
  ADD COLUMN audio_url text CHECK (audio_url IS NULL OR audio_url ~ '^/assets/audio/[a-z0-9][a-z0-9._-]*\.(mp3|m4a|ogg)$');

COMMENT ON COLUMN lessons.audio_url IS
  'Optional spoken summary, a file under site/assets/audio/. Set from the lesson file once the founder has listened to it.';
