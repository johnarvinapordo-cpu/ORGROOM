-- RÉROOM independent page-by-page onboarding guides.
-- Existing accounts are seeded as auto-ineligible. Only accounts created by
-- the updated account-creation path are marked onboarding_auto_enabled = 1.
-- This migration preserves the existing single-tour status columns for
-- compatibility with earlier releases; they are not used for page progress.

ALTER TABLE orgroom_user_preferences
  MODIFY onboarding_guide_status ENUM('COMPLETED','DISMISSED') NULL;

-- Existing installations may have created the legacy timestamp as NOT NULL.
-- The new preference row for a newly created account starts unresolved.
ALTER TABLE orgroom_user_preferences
  MODIFY onboarding_guide_resolved_at DATETIME NULL;

-- MySQL/MariaDB-compatible idempotent column addition.
SET @orgroom_sql := IF(
  (SELECT COUNT(*) FROM information_schema.COLUMNS
   WHERE TABLE_SCHEMA = DATABASE()
     AND TABLE_NAME = 'orgroom_user_preferences'
     AND COLUMN_NAME = 'onboarding_auto_enabled') = 0,
  'ALTER TABLE orgroom_user_preferences ADD COLUMN onboarding_auto_enabled TINYINT(1) NOT NULL DEFAULT 0',
  'SELECT 1'
);
PREPARE orgroom_stmt FROM @orgroom_sql;
EXECUTE orgroom_stmt;
DEALLOCATE PREPARE orgroom_stmt;

CREATE TABLE IF NOT EXISTS orgroom_user_guide_progress (
  user_id INT NOT NULL,
  guide_key VARCHAR(80) NOT NULL,
  status ENUM('COMPLETED','DISMISSED') NOT NULL,
  resolved_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, guide_key),
  INDEX idx_orgroom_guide_progress_status (user_id, status),
  CONSTRAINT fk_orgroom_user_guide_progress_user
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Existing accounts are not interrupted by the new automatic page tours.
INSERT IGNORE INTO orgroom_user_preferences
  (user_id, onboarding_guide_status, onboarding_guide_resolved_at, onboarding_auto_enabled)
SELECT id, NULL, NULL, 0 FROM users;
