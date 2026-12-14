-- Saved AI whiteboard lessons & thumbnail previews (Flyway V3)

CREATE TABLE IF NOT EXISTS saved_whiteboard_lessons (
    id VARCHAR(64) NOT NULL,
    user_id VARCHAR(64) NOT NULL,
    course_id VARCHAR(64),
    document_id VARCHAR(64),
    problem_id VARCHAR(64),
    source_type VARCHAR(32) NOT NULL,
    title VARCHAR(255) NOT NULL,
    topic VARCHAR(255),
    step_count INTEGER NOT NULL,
    estimated_minutes INTEGER NOT NULL,
    lesson_json TEXT NOT NULL,
    thumbnail_data_url TEXT,
    created_at TIMESTAMP(6) WITH TIME ZONE NOT NULL,
    updated_at TIMESTAMP(6) WITH TIME ZONE NOT NULL,
    PRIMARY KEY (id)
);

CREATE INDEX IF NOT EXISTS idx_saved_wb_user_updated ON saved_whiteboard_lessons (user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_saved_wb_user_doc ON saved_whiteboard_lessons (user_id, document_id);
CREATE INDEX IF NOT EXISTS idx_saved_wb_user_prob ON saved_whiteboard_lessons (user_id, problem_id);
