-- RÉROOM actual room usage sessions (additive and backward-compatible).
-- Run once on the existing database. Does not rewrite checked_at or legacy rows.
ALTER TABLE room_usage_checks
  ADD COLUMN actual_started_at DATETIME(3) NULL AFTER checked_at,
  ADD COLUMN actual_ended_at DATETIME(3) NULL AFTER actual_started_at,
  ADD COLUMN started_by_user_id INT NULL AFTER actual_ended_at,
  ADD COLUMN ended_by_user_id INT NULL AFTER started_by_user_id,
  ADD COLUMN start_method VARCHAR(20) NULL AFTER ended_by_user_id;

ALTER TABLE room_usage_checks
  ADD CONSTRAINT fk_usage_started_by FOREIGN KEY (started_by_user_id) REFERENCES users(id) ON DELETE SET NULL,
  ADD CONSTRAINT fk_usage_ended_by FOREIGN KEY (ended_by_user_id) REFERENCES users(id) ON DELETE SET NULL;
