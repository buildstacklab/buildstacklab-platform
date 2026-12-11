-- Allow SUPER_HARD difficulty tier on PostgreSQL problems table
ALTER TABLE problems DROP CONSTRAINT IF EXISTS problems_difficulty_check;
ALTER TABLE problems ADD CONSTRAINT problems_difficulty_check
    CHECK (difficulty IN ('EASY', 'MEDIUM', 'HARD', 'SUPER_HARD'));
