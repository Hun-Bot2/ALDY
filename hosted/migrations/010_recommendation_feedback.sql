-- Recommendation feedback and its consent records (specs/recommendation-feedback). Additive only.
-- Evaluation labels: never read by the planner, never part of a snapshot key.
CREATE TABLE recommendation_feedback (
    sequence INTEGER PRIMARY KEY AUTOINCREMENT,
    entry_id TEXT NOT NULL UNIQUE,
    learner_id TEXT NOT NULL REFERENCES learners(learner_id),
    schema_version INTEGER NOT NULL CHECK (schema_version = 1),
    occurred_at TEXT NOT NULL,
    recorded_at TEXT NOT NULL,
    source TEXT NOT NULL CHECK (source IN ('manual')),
    payload TEXT NOT NULL,
    supersedes TEXT UNIQUE REFERENCES recommendation_feedback(entry_id),
    canonical TEXT NOT NULL,
    CHECK (supersedes IS NULL OR supersedes != entry_id),
    CHECK (occurred_at <= recorded_at)
);
CREATE INDEX recommendation_feedback_owner ON recommendation_feedback(learner_id,sequence);
CREATE TRIGGER recommendation_feedback_no_update BEFORE UPDATE ON recommendation_feedback
BEGIN SELECT RAISE(ABORT, 'recommendation feedback is append-only'); END;
CREATE TRIGGER recommendation_feedback_no_delete BEFORE DELETE ON recommendation_feedback
BEGIN SELECT RAISE(ABORT, 'recommendation feedback is append-only'); END;
INSERT INTO schema_migrations(version,name) VALUES (10,'010_recommendation_feedback');
