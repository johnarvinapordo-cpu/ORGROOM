-- RÉROOM: safely link recurring timetable rows to teacher accounts.
-- Only links a schedule when the instructor text exactly matches ONE users.name
-- (case-insensitive, trimmed). Existing instructor_user_id values are preserved.
-- Review unmatched aliases manually; do not guess ownership from partial names.

UPDATE weekly_room_schedules AS w
INNER JOIN (
  SELECT LOWER(TRIM(name)) AS normalized_name, MIN(id) AS user_id
  FROM users
  WHERE TRIM(COALESCE(name, '')) <> ''
  GROUP BY LOWER(TRIM(name))
  HAVING COUNT(*) = 1
) AS matched_user
  ON LOWER(TRIM(w.instructor)) = matched_user.normalized_name
SET w.instructor_user_id = matched_user.user_id
WHERE w.instructor_user_id IS NULL
  AND w.is_active = 1
  AND TRIM(COALESCE(w.instructor, '')) <> '';

-- Verification: rows still needing a manual account link.
SELECT w.id, w.instructor, w.day_of_week, w.facility_id
FROM weekly_room_schedules AS w
WHERE w.is_active = 1
  AND TRIM(COALESCE(w.instructor, '')) <> ''
  AND w.instructor_user_id IS NULL
ORDER BY w.instructor, w.day_of_week, w.id;
