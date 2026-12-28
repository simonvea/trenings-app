import type { DatabaseSync } from 'node:sqlite';

// Completing a block early leaves its remaining sessions planned, on dates a new block may reuse
const reachableSessions = `workout_sessions AS s
	INNER JOIN cycles AS c ON c.id = s.cycle_id
	INNER JOIN training_blocks AS b ON b.id = c.block_id
	WHERE (b.completed_date IS NULL OR s.status = 'completed')`;

/** The session to show for a date. The running block goes before finished ones. */
export function sessionIdOnDate(db: DatabaseSync, date: string): number | undefined {
	const row = db
		.prepare(
			`SELECT s.id FROM ${reachableSessions} AND s.planned_date = ?
			 ORDER BY b.completed_date IS NULL DESC, s.id DESC
			 LIMIT 1`
		)
		.get(date) as { id: number } | undefined;
	return row?.id;
}

export function neighbouringSessionDates(
	db: DatabaseSync,
	date: string
): { previousDate: string | null; nextDate: string | null } {
	return db
		.prepare(
			`SELECT
				(SELECT MAX(s.planned_date) FROM ${reachableSessions} AND s.planned_date < ?) AS previousDate,
				(SELECT MIN(s.planned_date) FROM ${reachableSessions} AND s.planned_date > ?) AS nextDate`
		)
		.get(date, date) as { previousDate: string | null; nextDate: string | null };
}
