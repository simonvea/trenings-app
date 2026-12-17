import { describe, expect, it } from 'vitest';
import { plannedMainSets, type WeekSets } from './mainSets';

const week: WeekSets = {
	set_1_percentage: 0.65,
	set_1_reps: 5,
	set_2_percentage: 0.75,
	set_2_reps: 5,
	set_3_percentage: 0.85,
	set_3_reps: -5
};

describe('plannedMainSets', () => {
	describe('given a three set week with an AMRAP top set and a training max of 100', () => {
		it('when planned, then each set weighs its percentage of the training max rounded up to 2.5', () => {
			// Arrange
			const trainingMax = 100;

			// Act
			const sets = plannedMainSets(week, trainingMax);

			// Assert
			expect(sets.map((s) => s.weight)).toEqual([65, 75, 85]);
		});

		it('when planned, then the negative top set reps become positive and mark the set as AMRAP', () => {
			// Arrange
			const trainingMax = 100;

			// Act
			const top = plannedMainSets(week, trainingMax)[2];

			// Assert
			expect(top).toEqual({ reps: 5, weight: 85, isAmrap: true, recordsReps: true });
		});
	});

	describe('given a 7th week with a fourth set at the full training max', () => {
		const seventh: WeekSets = {
			...week,
			set_3_reps: 5,
			set_3_percentage: 0.9,
			set_4_percentage: 1,
			set_4_reps: 5
		};

		it('when planned, then a fourth set is added that records its reps', () => {
			// Arrange
			const trainingMax = 100;

			// Act
			const sets = plannedMainSets(seventh, trainingMax);

			// Assert
			expect(sets).toHaveLength(4);
			expect(sets[3]).toEqual({ reps: 5, weight: 100, isAmrap: false, recordsReps: true });
		});
	});
});
