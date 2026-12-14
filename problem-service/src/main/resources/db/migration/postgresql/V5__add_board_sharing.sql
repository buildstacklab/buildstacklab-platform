-- Public read-only sharing for AI whiteboard lessons and freehand canvases (Flyway V5)

ALTER TABLE saved_whiteboard_lessons ADD COLUMN IF NOT EXISTS share_token VARCHAR(64);
ALTER TABLE saved_whiteboard_lessons ADD COLUMN IF NOT EXISTS is_public BOOLEAN NOT NULL DEFAULT FALSE;
CREATE UNIQUE INDEX IF NOT EXISTS idx_saved_wb_share_token ON saved_whiteboard_lessons (share_token);

ALTER TABLE problem_whiteboards ADD COLUMN IF NOT EXISTS share_token VARCHAR(64);
ALTER TABLE problem_whiteboards ADD COLUMN IF NOT EXISTS is_public BOOLEAN NOT NULL DEFAULT FALSE;
CREATE UNIQUE INDEX IF NOT EXISTS idx_prob_wb_share_token ON problem_whiteboards (share_token);
