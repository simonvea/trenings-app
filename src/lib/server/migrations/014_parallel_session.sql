-- Another session done alongside this one, sets alternating between the two. Recorded by the
-- phone at completion, since a session in progress only exists there. No foreign key: the link is
-- a fact about the workout, and deleting the other session must not be blocked by it.
ALTER TABLE workout_sessions ADD COLUMN parallel_session_id INTEGER;
