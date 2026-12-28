import type { DatabaseSync } from 'node:sqlite';

/** The session to show for a date. The running block goes before completed ones. */
export function sessionIdOnDate(db: DatabaseSync, date: string): number | undefined {
	const row = db
		.prepare(
			`SELECT s.id FROM workout_sessions AS s
			 INNER JOIN cycles AS c ON c.id = s.cycle_id
			 INNER JOIN training_blocks AS b ON b.id = c.block_id
			 WHERE s.planned_date = ? AND s.status != 'skipped'
			 ORDER BY b.completed_date IS NULL DESC, s.id DESC
			 LIMIT 1`
		)
		.get(date) as { id: number } | undefined;
	return row?.id;
}

/**
 * The sessions before and after a session, or around a date without one, passing over skipped
 * ones. Ordered by date and then id, so sessions sharing a date are all reached.
 */
export function neighbouringSessions(
	db: DatabaseSync,
	{ date, id = 0 }: { date: string; id?: number }
): { previousId: number | undefined; nextId: number | undefined } {
	const previous = db
		.prepare(
			`SELECT id FROM workout_sessions
			 WHERE (planned_date, id) < (?, ?) AND status != 'skipped'
			 ORDER BY planned_date DESC, id DESC LIMIT 1`
		)
		.get(date, id) as { id: number } | undefined;
	const next = db
		.prepare(
			`SELECT id FROM workout_sessions
			 WHERE (planned_date, id) > (?, ?) AND status != 'skipped'
			 ORDER BY planned_date, id LIMIT 1`
		)
		.get(date, id) as { id: number } | undefined;
	return { previousId: previous?.id, nextId: next?.id };
}
