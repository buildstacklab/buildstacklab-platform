-- BuildStackLab PostgreSQL baseline schema (Flyway V1)

CREATE TABLE users (
    id VARCHAR(64) NOT NULL,
    avatar_url VARCHAR(256),
    created_at TIMESTAMP(6) WITH TIME ZONE NOT NULL,
    email VARCHAR(128) NOT NULL,
    full_name VARCHAR(128),
    password_hash VARCHAR(256) NOT NULL,
    role VARCHAR(32) NOT NULL CHECK (role IN ('LEARNER', 'INSTRUCTOR', 'ADMIN')),
    token_version INTEGER NOT NULL,
    updated_at TIMESTAMP(6) WITH TIME ZONE,
    PRIMARY KEY (id),
    CONSTRAINT uq_users_email UNIQUE (email)
);

CREATE TABLE courses (
    id VARCHAR(64) NOT NULL,
    created_at TIMESTAMP(6) WITH TIME ZONE,
    description TEXT,
    platform VARCHAR(64),
    title VARCHAR(255) NOT NULL,
    user_id VARCHAR(64),
    PRIMARY KEY (id)
);

CREATE INDEX idx_courses_user_id ON courses (user_id);

CREATE TABLE course_documents (
    id VARCHAR(64) NOT NULL,
    content_type VARCHAR(128),
    course_id VARCHAR(64) NOT NULL,
    extracted_summary TEXT,
    extracted_text TEXT,
    file_data BYTEA,
    file_size BIGINT,
    filename VARCHAR(255) NOT NULL,
    status VARCHAR(32),
    title VARCHAR(255) NOT NULL,
    track VARCHAR(32),
    uploaded_at TIMESTAMP(6) WITH TIME ZONE,
    user_id VARCHAR(64),
    PRIMARY KEY (id)
);

CREATE INDEX idx_doc_course_id ON course_documents (course_id);

CREATE TABLE course_document_problem_ids (
    document_id VARCHAR(64) NOT NULL,
    problem_id VARCHAR(64),
    CONSTRAINT fk_doc_problem_ids_doc FOREIGN KEY (document_id) REFERENCES course_documents (id) ON DELETE CASCADE
);

CREATE TABLE problems (
    id VARCHAR(64) NOT NULL,
    category VARCHAR(64),
    course_id VARCHAR(64),
    description TEXT,
    difficulty VARCHAR(32) NOT NULL CHECK (difficulty IN ('EASY', 'MEDIUM', 'HARD')),
    document_id VARCHAR(64),
    game_intuition TEXT,
    slug VARCHAR(255) NOT NULL,
    test_harness_code TEXT,
    title VARCHAR(255) NOT NULL,
    track VARCHAR(32) CHECK (track IN ('ALGORITHMS', 'SYSTEMS', 'DATABASE', 'SYS_DESIGN', 'SDK')),
    PRIMARY KEY (id)
);

CREATE INDEX idx_problems_course_id ON problems (course_id);
CREATE INDEX idx_problems_document_id ON problems (document_id);
CREATE INDEX idx_problems_track ON problems (track);

CREATE TABLE problem_constraints (
    problem_id VARCHAR(64) NOT NULL,
    constraint_text TEXT,
    CONSTRAINT fk_problem_constraints_problem FOREIGN KEY (problem_id) REFERENCES problems (id) ON DELETE CASCADE
);

CREATE TABLE problem_invariants (
    problem_id VARCHAR(64) NOT NULL,
    invariant_text TEXT,
    CONSTRAINT fk_problem_invariants_problem FOREIGN KEY (problem_id) REFERENCES problems (id) ON DELETE CASCADE
);

CREATE TABLE problem_starter_templates (
    problem_id VARCHAR(64) NOT NULL,
    language VARCHAR(32) NOT NULL,
    template_code TEXT,
    PRIMARY KEY (problem_id, language),
    CONSTRAINT fk_problem_starters_problem FOREIGN KEY (problem_id) REFERENCES problems (id) ON DELETE CASCADE
);

CREATE TABLE problem_tags (
    problem_id VARCHAR(64) NOT NULL,
    tag_name VARCHAR(64),
    CONSTRAINT fk_problem_tags_problem FOREIGN KEY (problem_id) REFERENCES problems (id) ON DELETE CASCADE
);

CREATE TABLE problem_test_case_ids (
    problem_id VARCHAR(64) NOT NULL,
    test_case_id VARCHAR(64),
    CONSTRAINT fk_problem_tc_ids_problem FOREIGN KEY (problem_id) REFERENCES problems (id) ON DELETE CASCADE
);

CREATE TABLE test_cases (
    id VARCHAR(64) NOT NULL,
    expected_output TEXT,
    explanation TEXT,
    input TEXT,
    is_sample BOOLEAN NOT NULL,
    problem_id VARCHAR(64) NOT NULL,
    PRIMARY KEY (id)
);

CREATE INDEX idx_tc_problem_id ON test_cases (problem_id);

CREATE TABLE submissions (
    id VARCHAR(64) NOT NULL,
    code TEXT,
    compile_error TEXT,
    failed_test_case_expected TEXT,
    failed_test_case_input TEXT,
    failed_test_case_output TEXT,
    language VARCHAR(32),
    memory_mb FLOAT(53),
    passed_test_cases INTEGER,
    problem_id VARCHAR(64) NOT NULL,
    runtime_ms FLOAT(53),
    status VARCHAR(32) CHECK (status IN ('ACCEPTED', 'WRONG_ANSWER', 'TIME_LIMIT_EXCEEDED', 'MEMORY_LIMIT_EXCEEDED', 'RUNTIME_ERROR', 'COMPILATION_ERROR', 'PENDING')),
    submitted_at TIMESTAMP(6) WITH TIME ZONE,
    total_test_cases INTEGER,
    user_id VARCHAR(64),
    PRIMARY KEY (id)
);

CREATE INDEX idx_sub_problem_id ON submissions (problem_id);
CREATE INDEX idx_sub_submitted_at ON submissions (submitted_at);
CREATE INDEX idx_sub_user_id ON submissions (user_id);

CREATE TABLE submission_execution_logs (
    submission_id VARCHAR(64) NOT NULL,
    log_line TEXT,
    CONSTRAINT fk_sub_logs_submission FOREIGN KEY (submission_id) REFERENCES submissions (id) ON DELETE CASCADE
);

CREATE TABLE code_drafts (
    id VARCHAR(64) NOT NULL,
    code TEXT,
    language VARCHAR(32) NOT NULL,
    problem_id VARCHAR(64) NOT NULL,
    updated_at TIMESTAMP(6) WITH TIME ZONE NOT NULL,
    user_id VARCHAR(64) NOT NULL,
    PRIMARY KEY (id),
    CONSTRAINT uq_code_draft_scope UNIQUE (user_id, problem_id, language)
);

CREATE TABLE problem_whiteboards (
    id VARCHAR(64) NOT NULL,
    data TEXT,
    problem_id VARCHAR(64) NOT NULL,
    updated_at TIMESTAMP(6) WITH TIME ZONE NOT NULL,
    user_id VARCHAR(64) NOT NULL,
    PRIMARY KEY (id),
    CONSTRAINT uq_problem_whiteboard_scope UNIQUE (user_id, problem_id)
);

CREATE TABLE problem_illustrations (
    id VARCHAR(64) NOT NULL,
    content_type VARCHAR(128) NOT NULL,
    created_at TIMESTAMP(6) WITH TIME ZONE NOT NULL,
    file_data BYTEA,
    file_size BIGINT,
    filename VARCHAR(255) NOT NULL,
    problem_id VARCHAR(64) NOT NULL,
    s3_key VARCHAR(512),
    title VARCHAR(255) NOT NULL,
    user_id VARCHAR(64),
    PRIMARY KEY (id)
);

CREATE INDEX idx_prob_ill_prob_id ON problem_illustrations (problem_id);
CREATE INDEX idx_prob_ill_created_at ON problem_illustrations (created_at);

CREATE TABLE user_problem_tags (
    id VARCHAR(64) NOT NULL,
    created_at TIMESTAMP(6) WITH TIME ZONE NOT NULL,
    problem_id VARCHAR(64) NOT NULL,
    tag VARCHAR(32) NOT NULL,
    user_id VARCHAR(64) NOT NULL,
    PRIMARY KEY (id),
    CONSTRAINT uq_user_problem_tag UNIQUE (user_id, problem_id, tag)
);
