-- UTC instant the session was started, from the timer on the phone (ISO 8601 with Z). Null for
-- sessions logged before this column or without the timer.
ALTER TABLE workout_sessions ADD COLUMN started_at TEXT;
