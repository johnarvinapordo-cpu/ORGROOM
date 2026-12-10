-- RÉROOM facility capacity configuration
-- Safe migration: only fills capacities that are NULL, zero, or negative.
-- Existing positive capacities are preserved.
-- Suggested defaults by facility type:
-- Classrooms: 55; laboratories: 50; consultation rooms: 50; activity areas: 60.

UPDATE facilities
SET capacity = CASE
  WHEN LOWER(TRIM(COALESCE(type, ''))) = 'classroom' THEN 55
  WHEN LOWER(TRIM(COALESCE(type, ''))) IN ('computer laboratory', 'laboratory') THEN 50
  WHEN LOWER(TRIM(COALESCE(type, ''))) = 'consultation room' THEN 50
  WHEN LOWER(TRIM(COALESCE(type, ''))) IN ('activity area', 'pool', 'swimming pool') THEN 60
  ELSE 50
END
WHERE capacity IS NULL OR capacity <= 0;

-- Verification: every active facility should now have a positive capacity.
SELECT id, name, type, capacity
FROM facilities
ORDER BY building, name;
