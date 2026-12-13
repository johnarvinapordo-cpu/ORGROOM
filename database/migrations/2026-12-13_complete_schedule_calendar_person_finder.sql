-- RÉROOM additive migration for recurring Teacher schedules, private notes,
-- and actual room-use timestamps.
--
-- SAFETY:
--   * Does not DELETE, DROP, TRUNCATE, reset, or recreate existing tables.
--   * Does not create or modify user accounts.
--   * Does not change reservations or weekly timetable rows.
--   * Does not infer or automatically assign Ryan Alexis Lapitan's schedules.
--   * Safe to rerun: checks existing columns, indexes, and foreign keys first.
--
-- Run this against the existing RÉROOM database in phpMyAdmin.

-- 1) Backward-compatible link from a weekly timetable row to an existing user.
--    The instructor text field remains unchanged and remains the display source.
SET @reroom_sql = IF(
  (SELECT COUNT(*) FROM information_schema.COLUMNS
   WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='weekly_room_schedules'
     AND COLUMN_NAME='instructor_user_id') = 0,
  'ALTER TABLE weekly_room_schedules ADD COLUMN instructor_user_id INT NULL AFTER instructor',
  'SELECT 1'
);
PREPARE reroom_stmt FROM @reroom_sql;
EXECUTE reroom_stmt;
DEALLOCATE PREPARE reroom_stmt;

SET @reroom_sql = IF(
  (SELECT COUNT(*) FROM information_schema.STATISTICS
   WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='weekly_room_schedules'
     AND COLUMN_NAME='instructor_user_id' AND SEQ_IN_INDEX=1) = 0,
  'ALTER TABLE weekly_room_schedules ADD INDEX idx_weekly_room_schedules_instructor_user (instructor_user_id)',
  'SELECT 1'
);
PREPARE reroom_stmt FROM @reroom_sql;
EXECUTE reroom_stmt;
DEALLOCATE PREPARE reroom_stmt;

SELECT COUNT(*) INTO @reroom_weekly_instructor_fk
FROM information_schema.KEY_COLUMN_USAGE
WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='weekly_room_schedules'
  AND COLUMN_NAME='instructor_user_id' AND REFERENCED_TABLE_NAME='users';
SELECT COUNT(*) INTO @reroom_weekly_instructor_orphans
FROM weekly_room_schedules w LEFT JOIN users u ON u.id=w.instructor_user_id
WHERE w.instructor_user_id IS NOT NULL AND u.id IS NULL;
SET @reroom_sql = IF(
  @reroom_weekly_instructor_fk = 0 AND @reroom_weekly_instructor_orphans = 0,
  'ALTER TABLE weekly_room_schedules ADD CONSTRAINT fk_weekly_room_schedules_instructor_user FOREIGN KEY (instructor_user_id) REFERENCES users(id) ON DELETE SET NULL',
  'SELECT 1'
);
PREPARE reroom_stmt FROM @reroom_sql;
EXECUTE reroom_stmt;
DEALLOCATE PREPARE reroom_stmt;

-- 2) Ensure the existing room-usage structure is present before adding the
--    new actual-session fields. This is the same additive base table used by
--    server/db.js; CREATE IF NOT EXISTS preserves any existing rows/table.
CREATE TABLE IF NOT EXISTS room_usage_checks (
  id INT PRIMARY KEY AUTO_INCREMENT,
  reservation_id INT NOT NULL,
  checked_by_user_id INT NULL,
  usage_status VARCHAR(30) NOT NULL DEFAULT 'NOT_CHECKED',
  checked_at DATETIME NULL,
  note VARCHAR(1000) DEFAULT '',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_usage_reservation (reservation_id),
  INDEX idx_usage_status (usage_status),
  INDEX idx_usage_checked_at (checked_at),
  CONSTRAINT fk_usage_reservation FOREIGN KEY (reservation_id) REFERENCES reservations(id) ON DELETE CASCADE,
  CONSTRAINT fk_usage_checker FOREIGN KEY (checked_by_user_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3) Add actual room-use timestamp columns without rewriting legacy checked_at.
SET @reroom_sql = IF(
  (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='room_usage_checks' AND COLUMN_NAME='actual_started_at') = 0,
  'ALTER TABLE room_usage_checks ADD COLUMN actual_started_at DATETIME(3) NULL', 'SELECT 1'
);
PREPARE reroom_stmt FROM @reroom_sql; EXECUTE reroom_stmt; DEALLOCATE PREPARE reroom_stmt;

SET @reroom_sql = IF(
  (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='room_usage_checks' AND COLUMN_NAME='actual_ended_at') = 0,
  'ALTER TABLE room_usage_checks ADD COLUMN actual_ended_at DATETIME(3) NULL', 'SELECT 1'
);
PREPARE reroom_stmt FROM @reroom_sql; EXECUTE reroom_stmt; DEALLOCATE PREPARE reroom_stmt;

SET @reroom_sql = IF(
  (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='room_usage_checks' AND COLUMN_NAME='started_by_user_id') = 0,
  'ALTER TABLE room_usage_checks ADD COLUMN started_by_user_id INT NULL', 'SELECT 1'
);
PREPARE reroom_stmt FROM @reroom_sql; EXECUTE reroom_stmt; DEALLOCATE PREPARE reroom_stmt;

SET @reroom_sql = IF(
  (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='room_usage_checks' AND COLUMN_NAME='ended_by_user_id') = 0,
  'ALTER TABLE room_usage_checks ADD COLUMN ended_by_user_id INT NULL', 'SELECT 1'
);
PREPARE reroom_stmt FROM @reroom_sql; EXECUTE reroom_stmt; DEALLOCATE PREPARE reroom_stmt;

SET @reroom_sql = IF(
  (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='room_usage_checks' AND COLUMN_NAME='start_method') = 0,
  'ALTER TABLE room_usage_checks ADD COLUMN start_method VARCHAR(20) NULL', 'SELECT 1'
);
PREPARE reroom_stmt FROM @reroom_sql; EXECUTE reroom_stmt; DEALLOCATE PREPARE reroom_stmt;

SELECT COUNT(*) INTO @reroom_usage_started_fk
FROM information_schema.KEY_COLUMN_USAGE
WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='room_usage_checks'
  AND COLUMN_NAME='started_by_user_id' AND REFERENCED_TABLE_NAME='users';
SELECT COUNT(*) INTO @reroom_usage_started_orphans
FROM room_usage_checks u LEFT JOIN users p ON p.id=u.started_by_user_id
WHERE u.started_by_user_id IS NOT NULL AND p.id IS NULL;
SET @reroom_sql = IF(
  @reroom_usage_started_fk = 0 AND @reroom_usage_started_orphans = 0,
  'ALTER TABLE room_usage_checks ADD CONSTRAINT fk_usage_started_by FOREIGN KEY (started_by_user_id) REFERENCES users(id) ON DELETE SET NULL',
  'SELECT 1'
);
PREPARE reroom_stmt FROM @reroom_sql; EXECUTE reroom_stmt; DEALLOCATE PREPARE reroom_stmt;

SELECT COUNT(*) INTO @reroom_usage_ended_fk
FROM information_schema.KEY_COLUMN_USAGE
WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='room_usage_checks'
  AND COLUMN_NAME='ended_by_user_id' AND REFERENCED_TABLE_NAME='users';
SELECT COUNT(*) INTO @reroom_usage_ended_orphans
FROM room_usage_checks u LEFT JOIN users p ON p.id=u.ended_by_user_id
WHERE u.ended_by_user_id IS NOT NULL AND p.id IS NULL;
SET @reroom_sql = IF(
  @reroom_usage_ended_fk = 0 AND @reroom_usage_ended_orphans = 0,
  'ALTER TABLE room_usage_checks ADD CONSTRAINT fk_usage_ended_by FOREIGN KEY (ended_by_user_id) REFERENCES users(id) ON DELETE SET NULL',
  'SELECT 1'
);
PREPARE reroom_stmt FROM @reroom_sql; EXECUTE reroom_stmt; DEALLOCATE PREPARE reroom_stmt;

-- 4) Private notes are isolated per reservation owner. The API independently
--    checks reservation ownership on every GET, PUT, and DELETE request.
CREATE TABLE IF NOT EXISTS reservation_personal_notes (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  reservation_id INT NOT NULL,
  owner_user_id INT NOT NULL,
  note_text TEXT NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_reservation_personal_note_owner (reservation_id, owner_user_id),
  INDEX idx_personal_notes_owner_updated (owner_user_id, updated_at),
  CONSTRAINT fk_personal_note_reservation FOREIGN KEY (reservation_id)
    REFERENCES reservations(id) ON DELETE CASCADE,
  CONSTRAINT fk_personal_note_owner FOREIGN KEY (owner_user_id)
    REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5) Verification only. These SELECT statements do not modify any data.
SELECT TABLE_NAME, COLUMN_NAME, COLUMN_TYPE, IS_NULLABLE
FROM information_schema.COLUMNS
WHERE TABLE_SCHEMA=DATABASE()
  AND ((TABLE_NAME='weekly_room_schedules' AND COLUMN_NAME='instructor_user_id')
    OR (TABLE_NAME='room_usage_checks' AND COLUMN_NAME IN ('actual_started_at','actual_ended_at','started_by_user_id','ended_by_user_id','start_method')))
ORDER BY TABLE_NAME, ORDINAL_POSITION;

SELECT TABLE_NAME, INDEX_NAME, COLUMN_NAME
FROM information_schema.STATISTICS
WHERE TABLE_SCHEMA=DATABASE()
  AND TABLE_NAME='weekly_room_schedules'
  AND COLUMN_NAME='instructor_user_id';

-- Ryan account verification: confirm the account and see which timetable rows
-- are already linked. This intentionally does not perform any UPDATE.
SELECT u.id, u.name, u.email, u.role,
       COUNT(w.id) AS linked_schedule_rows,
       GROUP_CONCAT(DISTINCT w.instructor ORDER BY w.instructor SEPARATOR ' | ') AS instructor_labels
FROM users u
LEFT JOIN weekly_room_schedules w ON w.instructor_user_id=u.id
WHERE u.id=12 AND LOWER(u.email)=LOWER('ryanalexis.lapitan@cmdi.edu.ph')
GROUP BY u.id, u.name, u.email, u.role;

-- Review candidate Ryan-labelled rows that are not linked to the verified
-- existing account. Do not link these automatically; confirm each label first.
SELECT w.id, w.instructor, w.day_of_week, w.start_time, w.end_time,
       w.activity_name, w.facility_id, w.instructor_user_id
FROM weekly_room_schedules w
WHERE LOWER(COALESCE(w.instructor,'')) LIKE '%ryan%'
ORDER BY w.instructor, w.day_of_week, w.start_time, w.id;

SELECT COUNT(*) AS personal_note_table_exists
FROM information_schema.TABLES
WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='reservation_personal_notes';

-- Foreign-key and data-quality verification (read only).
SELECT TABLE_NAME, CONSTRAINT_NAME, COLUMN_NAME, REFERENCED_TABLE_NAME, REFERENCED_COLUMN_NAME
FROM information_schema.KEY_COLUMN_USAGE
WHERE TABLE_SCHEMA=DATABASE()
  AND ((TABLE_NAME='weekly_room_schedules' AND COLUMN_NAME='instructor_user_id')
    OR (TABLE_NAME='room_usage_checks' AND COLUMN_NAME IN ('started_by_user_id','ended_by_user_id')))
  AND REFERENCED_TABLE_NAME IS NOT NULL
ORDER BY TABLE_NAME, COLUMN_NAME;

SELECT @reroom_weekly_instructor_orphans AS weekly_instructor_user_orphan_count,
       @reroom_usage_started_orphans AS usage_started_by_orphan_count,
       @reroom_usage_ended_orphans AS usage_ended_by_orphan_count;

-- Full active instructor-label directory for manual identity verification.
-- This includes names that do not contain "Ryan" and does not update any row.
SELECT TRIM(instructor) AS instructor_label,
       COUNT(*) AS active_schedule_rows,
       SUM(CASE WHEN instructor_user_id=12 THEN 1 ELSE 0 END) AS linked_to_existing_ryan_account
FROM weekly_room_schedules
WHERE is_active=1 AND TRIM(COALESCE(instructor,''))<>''
GROUP BY TRIM(instructor)
ORDER BY instructor_label;
