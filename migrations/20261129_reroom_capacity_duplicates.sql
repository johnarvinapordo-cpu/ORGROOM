-- RÉROOM migration: classroom capacity and duplicate booking review
-- Safe to run more than once on MySQL 8 / Aiven. No records or tables are dropped.
-- reservations.attendees already stores the headcount; the UI labels it "Number of Students"
-- for facilities whose type is Classroom. No second count column is necessary.

USE `defaultdb`;

-- Persist the user's duplicate-warning acknowledgement for authorized review.
SET @has_duplicate_flag = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'reservations'
    AND COLUMN_NAME = 'duplicate_conflict_flag'
);
SET @ddl_duplicate_flag = IF(
  @has_duplicate_flag = 0,
  'ALTER TABLE `reservations` ADD COLUMN `duplicate_conflict_flag` TINYINT(1) NOT NULL DEFAULT 0 AFTER `decision_source`',
  'SELECT 1'
);
PREPARE reroom_stmt FROM @ddl_duplicate_flag;
EXECUTE reroom_stmt;
DEALLOCATE PREPARE reroom_stmt;

SET @has_duplicate_details = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'reservations'
    AND COLUMN_NAME = 'duplicate_conflict_details'
);
SET @ddl_duplicate_details = IF(
  @has_duplicate_details = 0,
  'ALTER TABLE `reservations` ADD COLUMN `duplicate_conflict_details` LONGTEXT NULL AFTER `duplicate_conflict_flag`',
  'SELECT 1'
);
PREPARE reroom_stmt FROM @ddl_duplicate_details;
EXECUTE reroom_stmt;
DEALLOCATE PREPARE reroom_stmt;

-- Set capacity to 55 only for records already classified as Classroom.
-- Laboratories, computer laboratories, activity areas, and other facility types are untouched.
UPDATE `facilities`
SET `capacity` = 55
WHERE LOWER(TRIM(`type`)) = 'classroom';

-- Move the existing CBS computer lab. Keep its ID, building_code, schedules,
-- reservations, image, capacity, and all other attributes unchanged.
UPDATE `facilities`
SET `building` = 'Building A'
WHERE `id` = 5
  AND `name` = 'Computer Laboratory CBS'
  AND LOWER(TRIM(`building`)) = 'cbs';

-- Verification: expect 23 classrooms at capacity 55 and one existing CBS lab under Building A.
SELECT `id`, `name`, `building`, `building_code`, `type`, `capacity`
FROM `facilities`
WHERE LOWER(TRIM(`type`)) = 'classroom'
   OR `name` = 'Computer Laboratory CBS'
ORDER BY `building`, `name`;

SELECT `COLUMN_NAME`, `COLUMN_TYPE`, `IS_NULLABLE`, `COLUMN_DEFAULT`
FROM information_schema.COLUMNS
WHERE TABLE_SCHEMA = DATABASE()
  AND TABLE_NAME = 'reservations'
  AND `COLUMN_NAME` IN ('attendees','duplicate_conflict_flag','duplicate_conflict_details')
ORDER BY ORDINAL_POSITION;
