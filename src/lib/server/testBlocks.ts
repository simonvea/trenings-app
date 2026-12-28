import type { DatabaseSync } from 'node:sqlite';

/** Test data: a block with one cycle. Returns the cycle id. */
export const insertBlock = (db: DatabaseSync, completedDate: string | null): number => {
	const block = db
		.prepare(
			`INSERT INTO training_blocks
			 (name, start_date, training_day_1, training_day_2, training_day_3, lift_day_1_id, lift_day_2_id, lift_day_3_id, completed_date)
			 VALUES ('Block', '2026-01-01', 'monday', 'tuesday', 'thursday', 1, 2, 3, ?)`
		)
		.run(completedDate);
	const cycle = db
		.prepare(
			`INSERT INTO cycles (block_id, cycle_number_in_block, cycle_type, start_date)
			 VALUES (?, 1, 'leader', '2026-01-01')`
		)
		.run(block.lastInsertRowid);
	return Number(cycle.lastInsertRowid);
};

/** Test data: a session in a cycle. Returns the session id. */
export const insertSession = (
	db: DatabaseSync,
	cycleId: number,
	plannedDate: string,
	status: 'planned' | 'completed' | 'skipped' = 'planned'
): number =>
	Number(
		db
			.prepare(
				`INSERT INTO workout_sessions (cycle_id, lift_id, week_number_in_cycle, week_template_id, planned_date, status)
				 VALUES (?, 1, 1, 1, ?, ?)`
			)
			.run(cycleId, plannedDate, status).lastInsertRowid
	);
