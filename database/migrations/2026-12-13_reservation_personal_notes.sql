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
