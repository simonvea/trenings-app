import { DatabaseSync } from 'node:sqlite';
import { beforeEach, describe, expect, it } from 'vitest';
import { migrate } from './migrations';

describe('assistance_sets', () => {
	describe('given a fresh database with every migration applied and one assistance exercise logged', () => {
		let db: DatabaseSync;
		let workId: number;

		beforeEach(() => {
			db = new DatabaseSync(':memory:');
			migrate(db);
			db.exec('PRAGMA foreign_keys = OFF');
			const { exercise_id } = db
				.prepare('SELECT id AS exercise_id FROM assistance_exercises LIMIT 1')
				.get() as { exercise_id: number };
			// Only the link to assistance_sets is under test, not a whole block behind the session
			db.exec(
				`INSERT INTO workout_sessions (cycle_id, lift_id, week_number_in_cycle, week_template_id, planned_date) VALUES (1, 1, 1, 1, '2026-01-01')`
			);
			workId = Number(
				db
					.prepare(
						'INSERT INTO assistance_work (session_id, exercise_id, sets, reps) VALUES (1, ?, 3, 18)'
					)
					.run(exercise_id).lastInsertRowid
			);
			db.exec('PRAGMA foreign_keys = ON');
		});

		it('when the reps of each set are stored, then they come back in set order', () => {
			// Arrange
			const insert = db.prepare('INSERT INTO assistance_sets VALUES (?, ?, ?)');
			insert.run(workId, 3, 5);
			insert.run(workId, 1, 7);
			insert.run(workId, 2, 6);

			// Act
			const reps = db
				.prepare(
					'SELECT reps FROM assistance_sets WHERE assistance_work_id = ? ORDER BY set_number'
				)
				.all(workId)
				.map((row) => row.reps);

			// Assert
			expect(reps).toEqual([7, 6, 5]);
		});

		it('when the same set number is stored twice, then the second is rejected', () => {
			// Arrange
			const insert = db.prepare('INSERT INTO assistance_sets VALUES (?, ?, ?)');
			insert.run(workId, 1, 7);

			// Act
			const act = () => insert.run(workId, 1, 6);

			// Assert
			expect(act).toThrow();
		});

		it('when the assistance work does not exist, then the set is rejected', () => {
			// Arrange
			const insert = db.prepare('INSERT INTO assistance_sets VALUES (?, ?, ?)');

			// Act
			const act = () => insert.run(9999, 1, 7);

			// Assert
			expect(act).toThrow();
		});
	});
});
