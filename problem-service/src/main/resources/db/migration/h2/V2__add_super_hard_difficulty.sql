-- Allow SUPER_HARD difficulty tier on H2 problems table
ALTER TABLE problems ALTER COLUMN difficulty ENUM('EASY', 'HARD', 'MEDIUM', 'SUPER_HARD') NOT NULL;
