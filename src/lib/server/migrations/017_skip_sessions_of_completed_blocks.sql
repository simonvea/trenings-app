-- Completing a block used to leave its remaining sessions planned, on dates a new block may reuse.
UPDATE workout_sessions SET status = 'skipped'
WHERE status = 'planned' AND cycle_id IN (
  SELECT c.id FROM cycles AS c
  INNER JOIN training_blocks AS b ON b.id = c.block_id
  WHERE b.completed_date IS NOT NULL
);
