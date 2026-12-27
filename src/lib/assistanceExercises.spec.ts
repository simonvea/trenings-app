import { describe, expect, it } from 'vitest';
import { groupExercises } from './assistanceExercises';

const exercise = (id: number, name: string, category?: string | null) => ({ id, name, category });

describe('groupExercises', () => {
	describe('given exercises from every category', () => {
		it('when grouped, then the groups are titled and ordered push, pull, legs/core', () => {
			// Arrange
			const exercises = [
				exercise(1, 'Leg Press', 'legs/core'),
				exercise(2, 'Face Pulls', 'pull'),
				exercise(3, 'Dips', 'push')
			];

			// Act
			const groups = groupExercises(exercises);

			// Assert
			expect(groups.map((group) => group.title)).toEqual(['Press', 'Trekk', 'Bein og kjerne']);
			expect(groups.map((group) => group.exercises.map((e) => e.id))).toEqual([[3], [2], [1]]);
		});
	});

	describe('given a category with names in mixed order and case', () => {
		it('when grouped, then the names are sorted alphabetically regardless of case', () => {
			// Arrange
			const exercises = [
				exercise(1, 'Tricep Pushdowns', 'push'),
				exercise(2, 'incline Press', 'push'),
				exercise(3, 'Dips', 'push')
			];

			// Act
			const [push] = groupExercises(exercises);

			// Assert
			expect(push.exercises.map((e) => e.name)).toEqual([
				'Dips',
				'incline Press',
				'Tricep Pushdowns'
			]);
		});
	});

	describe('given exercises with a missing or unknown category', () => {
		it('when grouped, then they come last under Annet', () => {
			// Arrange
			const exercises = [
				exercise(1, 'Yoga', 'mobility'),
				exercise(2, 'Farmer Walk', null),
				exercise(3, 'Dips', 'push')
			];

			// Act
			const groups = groupExercises(exercises);

			// Assert
			expect(groups.map((group) => group.title)).toEqual(['Press', 'Annet']);
			expect(groups[1].exercises.map((e) => e.name)).toEqual(['Farmer Walk', 'Yoga']);
		});
	});

	describe('given a category without exercises', () => {
		it('when grouped, then the category has no group', () => {
			// Arrange
			const exercises = [exercise(1, 'Dips', 'push')];

			// Act
			const groups = groupExercises(exercises);

			// Assert
			expect(groups.map((group) => group.title)).toEqual(['Press']);
		});
	});
});
