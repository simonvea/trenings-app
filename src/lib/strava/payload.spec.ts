import { describe, expect, it } from 'vitest';
import { buildActivity, combineActivities, type ActivityInput } from './payload';

const start = new Date('2026-12-01T16:00:00Z');

const input = (overrides: Partial<ActivityInput> = {}): ActivityInput => ({
	sessionId: 7,
	liftName: 'Squat',
	weekName: '5/3/1+',
	startTime: start,
	utcOffsetSeconds: 3600,
	durationSeconds: 3000,
	mainSets: [
		{ reps: 5, weight: 65 },
		{ reps: 5, weight: 75 },
		{ reps: 8, weight: 85 }
	],
	supplemental: undefined,
	notes: null,
	assistance: [],
	...overrides
});

const built = (overrides: Partial<ActivityInput> = {}) => {
	const result = buildActivity(input(overrides));
	if (!result.ok) throw new Error(result.error);
	return result.value;
};

describe('buildActivity', () => {
	describe('given a squat session with three main sets', () => {
		it('when built, then each main set is a Strava set with its reps and weight', () => {
			// Arrange
			const overrides = {};

			// Act
			const { file } = built(overrides);

			// Assert
			expect(file.sets.map((s) => [s.exercise_type, s.repetitions, s.weight])).toEqual([
				['BARBELL_BACK_SQUAT', 5, 65],
				['BARBELL_BACK_SQUAT', 5, 75],
				['BARBELL_BACK_SQUAT', 8, 85]
			]);
		});

		it('when built, then the file starts at the session start in UTC with the local offset', () => {
			// Arrange
			const overrides = {};

			// Act
			const { file } = built(overrides);

			// Assert
			expect(file).toMatchObject({
				version: '1.0',
				start_time: '2026-12-01T16:00:00.000Z',
				utc_offset: 3600,
				elapsed_time: 3000
			});
		});

		it('when built, then the sets are spread over the session in order, none starting before it', () => {
			// Arrange
			const overrides = {};

			// Act
			const starts = built(overrides).file.sets.map((s) => Date.parse(s.start_time));

			// Assert
			expect(starts[0]).toBe(start.getTime());
			expect(starts).toEqual([...starts].sort((a, b) => a - b));
			expect(starts.at(-1)!).toBeLessThan(start.getTime() + 3000 * 1000);
		});

		it('when built, then the name is the Norwegian lift and the week type, and the external id names the session', () => {
			// Arrange
			const overrides = {};

			// Act
			const activity = built(overrides);

			// Assert
			expect(activity.name).toBe('Styrke: Knebøy · 5/3/1+');
			expect(activity.externalId).toBe('trenings-app-session-7');
		});

		it('when no duration was timed, then the elapsed time is estimated from the number of sets', () => {
			// Arrange
			const overrides = { durationSeconds: null };

			// Act
			const { file } = built(overrides);

			// Assert
			expect(file.elapsed_time).toBe(3 * 60);
		});
	});

	describe('given supplemental and assistance work', () => {
		it('when supplemental sets were done, then each is added after the main sets as the lift', () => {
			// Arrange
			const overrides = { supplemental: { sets: 5, reps: 10, weight: 50 } };

			// Act
			const { file } = built(overrides);

			// Assert
			const supplemental = file.sets.slice(3);
			expect(supplemental).toHaveLength(5);
			expect(supplemental[0]).toMatchObject({
				exercise_type: 'BARBELL_BACK_SQUAT',
				repetitions: 10,
				weight: 50
			});
		});

		it('when an assistance exercise has three sets, then each set is added with its own reps', () => {
			// Arrange
			const overrides = {
				assistance: [
					{ name: 'Dumbbell Row', weight: 20, repsPerSet: [7, 6, 5], approximated: false }
				]
			};

			// Act
			const { file } = built(overrides);

			// Assert
			expect(file.sets.slice(3).map((s) => [s.exercise_type, s.repetitions, s.weight])).toEqual([
				['DUMBBELL_ROW', 7, 20],
				['DUMBBELL_ROW', 6, 20],
				['DUMBBELL_ROW', 5, 20]
			]);
		});

		it('when an assistance exercise has no weight, then the sets carry none', () => {
			// Arrange
			const overrides = {
				assistance: [{ name: 'Push Ups', weight: null, repsPerSet: [15], approximated: false }]
			};

			// Act
			const { file } = built(overrides);

			// Assert
			expect(file.sets.at(-1)).not.toHaveProperty('weight');
		});

		it('when the exercise is assisted dips, then the weight is the help given and is left out', () => {
			// Arrange
			const overrides = {
				assistance: [{ name: 'Assisted Dips', weight: 30, repsPerSet: [8], approximated: false }]
			};

			// Act
			const { file } = built(overrides);

			// Assert
			expect(file.sets.at(-1)).toMatchObject({ exercise_type: 'ASSISTED_CHEST_DIP' });
			expect(file.sets.at(-1)).not.toHaveProperty('weight');
		});

		it('when an exercise has no Strava type, then it is left out of the sets and named in the description', () => {
			// Arrange
			const overrides = {
				assistance: [{ name: 'Zercher Squat', weight: 40, repsPerSet: [8], approximated: false }]
			};

			// Act
			const { file, description } = built(overrides);

			// Assert
			expect(file.sets).toHaveLength(3);
			expect(description).toContain('Zercher Squat');
		});

		it('when the reps per set were estimated from the total, then the description says so', () => {
			// Arrange
			const overrides = {
				assistance: [
					{ name: 'Dumbbell Row', weight: 20, repsPerSet: [6, 6, 6], approximated: true }
				]
			};

			// Act
			const { description } = built(overrides);

			// Assert
			expect(description).toContain('Dumbbell Row');
			expect(description).toMatch(/anslått/);
		});

		it('when the session has a comment, then it is the description', () => {
			// Arrange
			const overrides = { notes: 'Kjentes tungt i dag' };

			// Act
			const { description } = built(overrides);

			// Assert
			expect(description).toBe('Kjentes tungt i dag');
		});

		it('when there is a comment and a note about a left out exercise, then the comment comes first', () => {
			// Arrange
			const overrides = {
				notes: 'Kjentes tungt i dag',
				assistance: [{ name: 'Zercher Squat', weight: 40, repsPerSet: [8], approximated: false }]
			};

			// Act
			const { description } = built(overrides);

			// Assert
			expect(description).toBe('Kjentes tungt i dag\nIkke med i loggen: Zercher Squat.');
		});

		it('when everything was mapped and exact, then the description is empty', () => {
			// Arrange
			const overrides = {};

			// Act
			const { description } = built(overrides);

			// Assert
			expect(description).toBe('');
		});
	});

	describe('given nothing was performed', () => {
		it('when there are no sets at all, then there is nothing to send', () => {
			// Arrange
			const overrides = { mainSets: [] };

			// Act
			const result = buildActivity(input(overrides));

			// Assert
			expect(result).toEqual({ ok: false, error: 'Ingen sett å sende' });
		});
	});
});

describe('combineActivities', () => {
	const squat = built();
	const row = built({
		sessionId: 8,
		liftName: 'Barbell Row',
		startTime: new Date('2026-12-01T17:00:00Z'),
		durationSeconds: 1200,
		mainSets: [{ reps: 5, weight: 60 }],
		notes: 'Roing etterpå'
	});

	describe('given a squat session and a row session from the same day', () => {
		it('when combined, then the sets of both are in one file in the order given', () => {
			// Arrange
			const parts = [squat, row];

			// Act
			const { file } = combineActivities(parts);

			// Assert
			expect(file.sets.map((s) => s.exercise_type)).toEqual([
				'BARBELL_BACK_SQUAT',
				'BARBELL_BACK_SQUAT',
				'BARBELL_BACK_SQUAT',
				'BENT_OVER_BARBELL_ROW'
			]);
		});

		it('when combined, then the second starts when the first ended, whatever start time it had of its own', () => {
			// Arrange
			const parts = [squat, row];

			// Act
			const { file } = combineActivities(parts);

			// Assert
			expect(file.start_time).toBe('2026-12-01T16:00:00.000Z');
			expect(file.sets.at(-1)?.start_time).toBe('2026-12-01T16:50:00.000Z');
		});

		it('when combined, then the elapsed time is both durations added', () => {
			// Arrange
			const parts = [squat, row];

			// Act
			const { file } = combineActivities(parts);

			// Assert
			expect(file.elapsed_time).toBe(3000 + 1200);
		});

		it('when combined, then the title names both lifts and the week type once', () => {
			// Arrange
			const parts = [squat, row];

			// Act
			const { name } = combineActivities(parts);

			// Assert
			expect(name).toBe('Styrke: Knebøy + Roing · 5/3/1+');
		});

		it('when combined, then the external id names both sessions', () => {
			// Arrange
			const parts = [squat, row];

			// Act
			const { externalId } = combineActivities(parts);

			// Assert
			expect(externalId).toBe('trenings-app-session-7-8');
		});

		it('when combined, then the descriptions are joined', () => {
			// Arrange
			const parts = [squat, row];

			// Act
			const { description } = combineActivities(parts);

			// Assert
			expect(description).toBe('Roing etterpå');
		});
	});

	describe('given a single session', () => {
		it('when combined, then it is returned as it was', () => {
			// Arrange
			const parts = [squat];

			// Act
			const combined = combineActivities(parts);

			// Assert
			expect(combined).toEqual(squat);
		});
	});

	describe('given sessions from different week types', () => {
		it('when combined, then the title lists each week type', () => {
			// Arrange
			const deload = built({ sessionId: 9, weekName: 'Deload' });

			// Act
			const { name } = combineActivities([squat, deload]);

			// Assert
			expect(name).toBe('Styrke: Knebøy + Knebøy · 5/3/1+ + Deload');
		});
	});
});
