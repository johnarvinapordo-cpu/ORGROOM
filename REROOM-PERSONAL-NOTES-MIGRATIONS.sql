-- RÉROOM calendar personal-note migrations
-- Run this entire script once in phpMyAdmin against the RÉROOM database.
-- Safe/additive only: CREATE TABLE IF NOT EXISTS; no existing rows are changed.

-- Additive private personal notes attached to existing reservations.
-- Safe to run repeatedly; does not modify existing reservation/user rows.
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

-- Additive private notes for an individual occurrence of an owned recurring timetable row.
-- Does not alter or delete existing timetable or reservation records.
CREATE TABLE IF NOT EXISTS weekly_schedule_personal_notes (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  weekly_schedule_id INT NOT NULL,
  owner_user_id INT NOT NULL,
  occurrence_date DATE NOT NULL,
  note_text TEXT NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_weekly_schedule_note_occurrence (weekly_schedule_id, owner_user_id, occurrence_date),
  INDEX idx_weekly_schedule_notes_owner_updated (owner_user_id, updated_at),
  CONSTRAINT fk_weekly_schedule_note_schedule FOREIGN KEY (weekly_schedule_id)
    REFERENCES weekly_room_schedules(id) ON DELETE CASCADE,
  CONSTRAINT fk_weekly_schedule_note_owner FOREIGN KEY (owner_user_id)
    REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Verification
SHOW TABLES LIKE '%personal_notes%';
SELECT COUNT(*) AS reservation_note_rows FROM reservation_personal_notes;
SELECT COUNT(*) AS weekly_schedule_note_rows FROM weekly_schedule_personal_notes;
