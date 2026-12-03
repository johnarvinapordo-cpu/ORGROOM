-- RÉROOM: additive, non-destructive facility soft-archive support.
-- The backend also applies these columns idempotently during startup via
-- addColumnIfMissing(). Run manually only if you prefer applying migrations
-- before deploying the backend. Existing facility, schedule, and reservation
-- rows are preserved.
ALTER TABLE facilities
  ADD COLUMN IF NOT EXISTS is_archived TINYINT(1) NOT NULL DEFAULT 0 AFTER schedule_configured,
  ADD COLUMN IF NOT EXISTS archived_at DATETIME NULL AFTER is_archived,
  ADD COLUMN IF NOT EXISTS archived_by_user_id INT NULL AFTER archived_at,
  ADD COLUMN IF NOT EXISTS archive_reason VARCHAR(2000) NOT NULL DEFAULT '' AFTER archived_by_user_id,
  ADD COLUMN IF NOT EXISTS archived_previous_status VARCHAR(40) NULL AFTER archive_reason;
