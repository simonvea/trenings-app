import { DatabaseSync } from 'node:sqlite';
import { beforeEach, describe, expect, it } from 'vitest';
import { migrate } from '../server/migrations';
import { loadActivityInput, loadCombinedActivity } from './activityInput.server';

describe('loadActivityInput', () => {
	let db: DatabaseSync;
	const exerciseId = (name: string): number =>
		(db.prepare('SELECT id FROM assistance_exercises WHERE name = ?').get(name) as { id: number })
			.id;

	// A completed 5+ week squat session at training max 100 with the FSL supplemental
	const completedSquat = (
		extra: { startedAt?: string | null; status?: string; topActualReps?: number | null } = {}
	) => {
		db.exec('PRAGMA foreign_keys = OFF');
		db.exec(`INSERT INTO cycles (id, block_id, cycle_number_in_block, cycle_type, supplemental_template_id, start_date)
			VALUES (1, 1, 1, 'leader', 1, '2026-12-01')`);
		db.prepare(
			`INSERT INTO workout_sessions (id, cycle_id, lift_id, week_number_in_cycle, week_template_id, planned_date, status, completed_date, started_at, duration_seconds)
			 VALUES (1, 1, 1, 1, 1, '2026-12-01', ?, '2026-12-01', ?, 3000)`
		).run(
			extra.status ?? 'completed',
			extra.startedAt === undefined ? '2026-12-01T16:00:00.000Z' : extra.startedAt
		);
		db.prepare(
			`INSERT INTO main_work (session_id, set_number, planned_weight, planned_reps, actual_weight, actual_reps, is_amrap, supplemental_done, training_max)
			 VALUES (1, 3, 85, 5, 85, ?, 1, 1, 100)`
		).run(extra.topActualReps === undefined ? 8 : extra.topActualReps);
		db.exec('PRAGMA foreign_keys = ON');
	};

	beforeEach(() => {
		db = new DatabaseSync(':memory:');
		migrate(db);
	});

	describe('given a completed squat session', () => {
		it('when loaded, then the first sets are rebuilt from the plan and the top set uses its actual reps', () => {
			// Arrange
			completedSquat();

			// Act
			const result = loadActivityInput(db, 1);

			// Assert
			expect(result).toMatchObject({
				ok: true,
				value: {
					sessionId: 1,
					liftName: 'Squat',
					weekName: '5+',
					durationSeconds: 3000,
					mainSets: [
						{ reps: 5, weight: 65 },
						{ reps: 5, weight: 75 },
						{ reps: 8, weight: 85 }
					]
				}
			});
		});

		it('when the supplemental was ticked, then its sets are included at the weight of the first set', () => {
			// Arrange
			completedSquat();

			// Act
			const result = loadActivityInput(db, 1);

			// Assert
			expect(result).toMatchObject({
				ok: true,
				value: { supplemental: { sets: 5, reps: 5, weight: 65 } }
			});
		});

		it('when the supplemental was not ticked, then there is none', () => {
			// Arrange
			completedSquat();
			db.exec('UPDATE main_work SET supplemental_done = 0');

			// Act
			const result = loadActivityInput(db, 1);

			// Assert
			expect(result).toMatchObject({ ok: true, value: { supplemental: undefined } });
		});

		it('when the top set was skipped, then it is left out', () => {
			// Arrange
			completedSquat({ topActualReps: null });

			// Act
			const result = loadActivityInput(db, 1);

			// Assert
			expect(result.ok && result.value.mainSets).toEqual([
				{ reps: 5, weight: 65 },
				{ reps: 5, weight: 75 }
			]);
		});

		it('when the session was logged with a start time, then that is the start', () => {
			// Arrange
			completedSquat();

			// Act
			const result = loadActivityInput(db, 1);

			// Assert
			expect(result.ok && result.value.startTime.toISOString()).toBe('2026-12-01T16:00:00.000Z');
		});

		it('when the session has a comment, then it is passed on', () => {
			// Arrange
			completedSquat();
			db.exec("UPDATE workout_sessions SET notes = 'Kjentes tungt i dag'");

			// Act
			const result = loadActivityInput(db, 1);

			// Assert
			expect(result.ok && result.value.notes).toBe('Kjentes tungt i dag');
		});

		it('when the session has no start time, then it starts at noon on the day it was completed', () => {
			// Arrange
			completedSquat({ startedAt: null });

			// Act
			const result = loadActivityInput(db, 1);

			// Assert
			const start = result.ok ? result.value.startTime : undefined;
			expect([
				start?.getFullYear(),
				start?.getMonth(),
				start?.getDate(),
				start?.getHours()
			]).toEqual([2026, 11, 1, 12]);
		});

		it('when another session without a start time was completed the same day, then this one starts an hour after noon', () => {
			// Arrange
			completedSquat({ startedAt: null });
			db.exec('PRAGMA foreign_keys = OFF');
			db.exec(`INSERT INTO workout_sessions (id, cycle_id, lift_id, week_number_in_cycle, week_template_id, planned_date, status, completed_date)
				VALUES (2, 1, 2, 1, 1, '2026-12-02', 'completed', '2026-12-01')`);
			db.exec(`INSERT INTO main_work (session_id, set_number, planned_weight, planned_reps, actual_weight, actual_reps, supplemental_done, training_max)
				VALUES (2, 3, 60, 5, 60, 5, 0, 70)`);
			db.exec('PRAGMA foreign_keys = ON');

			// Act
			const first = loadActivityInput(db, 1);
			const second = loadActivityInput(db, 2);

			// Assert
			const hours = [first, second].map((r) => (r.ok ? r.value.startTime.getHours() : undefined));
			expect(hours).toEqual([12, 13]);
		});

		it("when the main work has no training max, then the lift's current one is used", () => {
			// Arrange
			completedSquat();
			db.exec('UPDATE main_work SET training_max = NULL');
			db.exec('UPDATE lifts SET current_training_max = 200 WHERE id = 1');

			// Act
			const result = loadActivityInput(db, 1);

			// Assert
			expect(result.ok && result.value.mainSets[0]).toEqual({ reps: 5, weight: 130 });
		});

		it('when assistance has per-set reps, then they are used as they were logged', () => {
			// Arrange
			completedSquat();
			const { lastInsertRowid } = db
				.prepare(
					'INSERT INTO assistance_work (session_id, exercise_id, sets, reps, weight) VALUES (1, ?, 3, 18, 20)'
				)
				.run(exerciseId('Dumbbell Row'));
			[7, 6, 5].forEach((reps, i) =>
				db.prepare('INSERT INTO assistance_sets VALUES (?, ?, ?)').run(lastInsertRowid, i + 1, reps)
			);

			// Act
			const result = loadActivityInput(db, 1);

			// Assert
			expect(result.ok && result.value.assistance).toEqual([
				{ name: 'Dumbbell Row', weight: 20, repsPerSet: [7, 6, 5], approximated: false }
			]);
		});

		it('when assistance was logged before per-set reps, then the total is split evenly and marked as approximated', () => {
			// Arrange
			completedSquat();
			db.prepare(
				'INSERT INTO assistance_work (session_id, exercise_id, sets, reps, weight) VALUES (1, ?, 3, 18, NULL)'
			).run(exerciseId('Push Ups'));

			// Act
			const result = loadActivityInput(db, 1);

			// Assert
			expect(result.ok && result.value.assistance).toEqual([
				{ name: 'Push Ups', weight: null, repsPerSet: [6, 6, 6], approximated: true }
			]);
		});
	});

	describe('given sessions that cannot be uploaded', () => {
		it('when the session does not exist, then it is an error', () => {
			// Arrange
			const missing = 99;

			// Act
			const result = loadActivityInput(db, missing);

			// Assert
			expect(result).toEqual({ ok: false, error: 'Fant ikke økta' });
		});

		it('when the session is not completed, then it is an error', () => {
			// Arrange
			completedSquat({ status: 'planned' });

			// Act
			const result = loadActivityInput(db, 1);

			// Assert
			expect(result).toEqual({ ok: false, error: 'Økta er ikke fullført' });
		});
	});

	describe('given two completed sessions from the same day', () => {
		const secondSession = () => {
			db.exec('PRAGMA foreign_keys = OFF');
			db.exec(`INSERT INTO workout_sessions (id, cycle_id, lift_id, week_number_in_cycle, week_template_id, planned_date, status, completed_date, duration_seconds)
				VALUES (2, 1, 2, 1, 1, '2026-12-02', 'completed', '2026-12-01', 600)`);
			db.exec(`INSERT INTO main_work (session_id, set_number, planned_weight, planned_reps, actual_weight, actual_reps, supplemental_done, training_max)
				VALUES (2, 3, 60, 5, 60, 5, 0, 70)`);
			db.exec('PRAGMA foreign_keys = ON');
		};

		it('when combined, then one activity covers both sessions', () => {
			// Arrange
			completedSquat({ startedAt: null });
			secondSession();

			// Act
			const result = loadCombinedActivity(db, [1, 2]);

			// Assert
			expect(result).toMatchObject({
				ok: true,
				value: { sessionIds: [1, 2], name: 'Styrke: Knebøy + Benkpress · 5+' }
			});
		});

		it('when one of them cannot be loaded, then the whole upload is an error', () => {
			// Arrange
			completedSquat({ startedAt: null });

			// Act
			const result = loadCombinedActivity(db, [1, 99]);

			// Assert
			expect(result).toEqual({ ok: false, error: 'Fant ikke økta' });
		});
	});
});
