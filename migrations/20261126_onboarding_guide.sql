-- RÉROOM first-time onboarding guide state (additive and repeatable).
-- A missing row means this authenticated account has not completed or skipped
-- its first guided tour. Manual replays do not update this row.
CREATE TABLE IF NOT EXISTS orgroom_user_preferences (
  user_id INT PRIMARY KEY,
  onboarding_guide_status ENUM('COMPLETED','DISMISSED') NOT NULL,
  onboarding_guide_resolved_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_orgroom_user_preferences_user
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
