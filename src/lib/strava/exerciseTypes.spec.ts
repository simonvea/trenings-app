import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { migrate } from '../server/migrations';
import { stravaExerciseType } from './exerciseTypes';

describe('stravaExerciseType', () => {
	describe('given a database with every migration applied', () => {
		const db = new DatabaseSync(':memory:');
		migrate(db);
		const names = [
			...db.prepare('SELECT name FROM lifts').all(),
			...db.prepare('SELECT name FROM assistance_exercises').all()
		].map((row) => String(row.name));

		it('when each seeded lift and assistance exercise is looked up, then all of them have a Strava type', () => {
			// Arrange
			const lookedUp = names.map((name) => [name, stravaExerciseType(name)]);

			// Act
			const unmapped = lookedUp.filter(([, type]) => type === undefined).map(([name]) => name);

			// Assert
			expect(names.length).toBeGreaterThan(20);
			expect(unmapped).toEqual([]);
		});
	});

	it('when the exercise is unknown, then there is no type', () => {
		// Arrange
		const name = 'Zercher Squat';

		// Act
		const type = stravaExerciseType(name);

		// Assert
		expect(type).toBeUndefined();
	});

	it('when the exercise is the barbell row, then it is the bent over barbell row', () => {
		// Arrange
		const name = 'Barbell Row';

		// Act
		const type = stravaExerciseType(name);

		// Assert
		expect(type).toBe('BENT_OVER_BARBELL_ROW');
	});
});
