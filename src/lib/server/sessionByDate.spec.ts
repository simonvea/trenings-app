import { DatabaseSync } from 'node:sqlite';
import { beforeEach, describe, expect, it } from 'vitest';
import { migrate } from './migrations';
import { neighbouringSessionDates, sessionIdOnDate } from './sessionByDate';

describe('sessions by date', () => {
	let db: DatabaseSync;

	beforeEach(() => {
		db = new DatabaseSync(':memory:');
		migrate(db);
	});

	const addBlock = (completedDate: string | null): number => {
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

	const addSession = (cycleId: number, date: string, status = 'planned'): number =>
		Number(
			db
				.prepare(
					`INSERT INTO workout_sessions (cycle_id, lift_id, week_number_in_cycle, week_template_id, planned_date, status)
					 VALUES (?, 1, 1, 1, ?, ?)`
				)
				.run(cycleId, date, status).lastInsertRowid
		);

	describe('given a block completed early and a running block that replaced it', () => {
		let finished: number;
		let running: number;

		beforeEach(() => {
			finished = addBlock('2026-01-10');
			running = addBlock(null);
		});

		it('when both have a planned session on the date, then the running block wins', () => {
			// Arrange
			addSession(finished, '2026-01-12');
			const expected = addSession(running, '2026-01-12');

			// Act
			const id = sessionIdOnDate(db, '2026-01-12');

			// Assert
			expect(id).toBe(expected);
		});

		it('when the finished block has a completed session on the date, then the running block still wins', () => {
			// Arrange
			addSession(finished, '2026-01-12', 'completed');
			const expected = addSession(running, '2026-01-12');

			// Act
			const id = sessionIdOnDate(db, '2026-01-12');

			// Assert
			expect(id).toBe(expected);
		});

		it('when only the finished block has a planned session on the date, then there is no session', () => {
			// Arrange
			addSession(finished, '2026-01-13');

			// Act
			const id = sessionIdOnDate(db, '2026-01-13');

			// Assert
			expect(id).toBeUndefined();
		});

		it('when the finished block has a completed session on the date, then it can still be opened', () => {
			// Arrange
			const expected = addSession(finished, '2026-01-05', 'completed');

			// Act
			const id = sessionIdOnDate(db, '2026-01-05');

			// Assert
			expect(id).toBe(expected);
		});

		it('when looking for neighbours, then sessions never done in the finished block are passed over', () => {
			// Arrange
			addSession(finished, '2026-01-05', 'completed');
			addSession(finished, '2026-01-08');
			addSession(running, '2026-01-12');
			addSession(finished, '2026-01-13');
			addSession(running, '2026-01-15');

			// Act
			const neighbours = neighbouringSessionDates(db, '2026-01-12');

			// Assert
			expect(neighbours).toEqual({ previousDate: '2026-01-05', nextDate: '2026-01-15' });
		});
	});

	it('given no sessions, when looking for neighbours, then both are null', () => {
		// Act
		const neighbours = neighbouringSessionDates(db, '2026-01-12');

		// Assert
		expect(neighbours).toEqual({ previousDate: null, nextDate: null });
	});
});
