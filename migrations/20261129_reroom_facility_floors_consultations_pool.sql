-- RÉROOM: School Building floor organization and additional facility records
-- Run this while the LOCAL XAMPP orgroom_db database is selected in phpMyAdmin.
-- Additive/idempotent: it preserves existing facility IDs, images, schedules,
-- reservations, and all unrelated facility records. It does not create schedules.

ALTER TABLE facilities
  ADD COLUMN IF NOT EXISTS floor VARCHAR(50) NULL AFTER building_code,
  ADD COLUMN IF NOT EXISTS location_description VARCHAR(255) NULL AFTER description,
  ADD COLUMN IF NOT EXISTS schedule_configured TINYINT(1) NOT NULL DEFAULT 1 AFTER status;

-- Assign floors only to the specifically identified School Building classrooms.
UPDATE facilities
SET floor = 'Ground Floor'
WHERE building = 'School Building'
  AND LOWER(TRIM(type)) = 'classroom'
  AND name REGEXP 'Room (1|2|3|4|5|6)$';

UPDATE facilities
SET floor = 'Second Floor'
WHERE building = 'School Building'
  AND LOWER(TRIM(type)) = 'classroom'
  AND name REGEXP 'Room (7|8|9|10)$';

UPDATE facilities
SET floor = 'Third Floor'
WHERE building = 'School Building'
  AND LOWER(TRIM(type)) = 'classroom'
  AND name REGEXP 'Room (11|12|13|14|15)$';

-- Restore/retain the existing Activity Area record. Its ID and all linked data stay intact.
UPDATE facilities
SET name = 'Activity Area', location_description = 'Near Canteen'
WHERE building = 'School Building'
  AND name IN ('School Building Activity Area', 'Activity Area');

-- Add the two missing classrooms only when the named facility is not already present.
INSERT INTO facilities
  (name, building, building_code, floor, capacity, type, description,
   location_description, status, schedule_configured, amenities)
SELECT 'School Building Room 12', 'School Building', 'SCH', 'Third Floor', 55,
       'Classroom', 'Classroom record added for floor organization. Weekly schedule is not configured yet.',
       NULL, 'AVAILABLE', 0, '[]'
WHERE NOT EXISTS (
  SELECT 1 FROM facilities WHERE building = 'School Building' AND name IN ('School Building Room 12', 'Room 12')
);

INSERT INTO facilities
  (name, building, building_code, floor, capacity, type, description,
   location_description, status, schedule_configured, amenities)
SELECT 'School Building Room 13', 'School Building', 'SCH', 'Third Floor', 55,
       'Classroom', 'Classroom record added for floor organization. Weekly schedule is not configured yet.',
       NULL, 'AVAILABLE', 0, '[]'
WHERE NOT EXISTS (
  SELECT 1 FROM facilities WHERE building = 'School Building' AND name IN ('School Building Room 13', 'Room 13')
);

-- Consultation rooms: floor is known; capacity, exact location, and schedules are not.
INSERT INTO facilities
  (name, building, building_code, floor, capacity, type, description,
   location_description, status, schedule_configured, amenities)
SELECT 'Consultation Room 1', 'School Building', 'SCH', 'Ground Floor', NULL,
       'Consultation Room', 'Consultation room. Weekly schedule has not been configured.',
       NULL, 'AVAILABLE', 0, '[]'
WHERE NOT EXISTS (SELECT 1 FROM facilities WHERE building = 'School Building' AND name = 'Consultation Room 1');

INSERT INTO facilities
  (name, building, building_code, floor, capacity, type, description,
   location_description, status, schedule_configured, amenities)
SELECT 'Consultation Room 2', 'School Building', 'SCH', 'Ground Floor', NULL,
       'Consultation Room', 'Consultation room. Weekly schedule has not been configured.',
       NULL, 'AVAILABLE', 0, '[]'
WHERE NOT EXISTS (SELECT 1 FROM facilities WHERE building = 'School Building' AND name = 'Consultation Room 2');

INSERT INTO facilities
  (name, building, building_code, floor, capacity, type, description,
   location_description, status, schedule_configured, amenities)
SELECT 'Consultation Room 3', 'School Building', 'SCH', 'Second Floor', NULL,
       'Consultation Room', 'Consultation room. Weekly schedule has not been configured.',
       NULL, 'AVAILABLE', 0, '[]'
WHERE NOT EXISTS (SELECT 1 FROM facilities WHERE building = 'School Building' AND name = 'Consultation Room 3');

INSERT INTO facilities
  (name, building, building_code, floor, capacity, type, description,
   location_description, status, schedule_configured, amenities)
SELECT 'Consultation Room 4', 'School Building', 'SCH', 'Second Floor', NULL,
       'Consultation Room', 'Consultation room. Weekly schedule has not been configured.',
       NULL, 'AVAILABLE', 0, '[]'
WHERE NOT EXISTS (SELECT 1 FROM facilities WHERE building = 'School Building' AND name = 'Consultation Room 4');

-- Pool is registered as a facility, but no building, floor, capacity, or schedule
-- was supplied. The explicit placeholder prevents the UI from implying otherwise.
INSERT INTO facilities
  (name, building, building_code, floor, capacity, type, description,
   location_description, status, schedule_configured, amenities)
SELECT 'Pool', 'Location not specified', 'UNLOCATED', NULL, NULL,
       'Pool', 'Pool facility record. Exact campus location and weekly schedule have not been provided.',
       'Exact location not provided', 'AVAILABLE', 0, '[]'
WHERE NOT EXISTS (SELECT 1 FROM facilities WHERE LOWER(TRIM(name)) = 'pool');

-- Verification result set: confirm floor assignments and that newly added
-- facilities remain unbookable until an administrator enters a real schedule.
SELECT id, name, building, floor, location_description, type, capacity,
       status, schedule_configured
FROM facilities
WHERE building = 'School Building'
   OR LOWER(TRIM(name)) = 'pool'
ORDER BY building, FIELD(floor, 'Ground Floor', 'Second Floor', 'Third Floor'), name;
