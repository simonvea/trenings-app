import { describe, expect, it } from 'vitest';
import { formatLastTime, parseSetReps, totalsOf } from './assistanceSets';

describe('totalsOf', () => {
	describe('given the reps of each set', () => {
		it('when summing, then it counts the sets and adds up the reps', () => {
			// Arrange
			const repsPerSet = [7, 6, 5];

			// Act
			const totals = totalsOf(repsPerSet);

			// Assert
			expect(totals).toEqual({ sets: 3, reps: 18 });
		});
	});
});

describe('formatLastTime', () => {
	describe('given a session with the reps of each set stored', () => {
		it('when formatting, then the reps are listed set by set', () => {
			// Arrange
			const lastTime = { sets: 3, reps: 18, weight: 0, repsPerSet: [7, 6, 5] };

			// Act
			const text = formatLastTime(lastTime);

			// Assert
			expect(text).toBe('Sist 7 · 6 · 5');
		});

		it('when it was done with a weight, then the weight follows the reps', () => {
			// Arrange
			const lastTime = { sets: 3, reps: 18, weight: 12.5, repsPerSet: [7, 6, 5] };

			// Act
			const text = formatLastTime(lastTime);

			// Assert
			expect(text).toBe('Sist 7 · 6 · 5 @ 12,5 kg');
		});
	});

	describe('given a session from before the reps of each set were stored', () => {
		it('when formatting, then it falls back to the number of sets and total reps', () => {
			// Arrange
			const lastTime = { sets: 3, reps: 18, weight: 20, repsPerSet: [] };

			// Act
			const text = formatLastTime(lastTime);

			// Assert
			expect(text).toBe('Sist 3 sett, 18 reps @ 20 kg');
		});
	});
});

describe('parseSetReps', () => {
	describe('given the reps field of each set as typed on the phone', () => {
		it('when all are whole numbers, then they are returned in order', () => {
			// Arrange
			const typed = ['7', '6', '5'];

			// Act
			const reps = parseSetReps(typed);

			// Assert
			expect(reps).toEqual([7, 6, 5]);
		});

		it('when a set was left empty or is zero, then it is skipped', () => {
			// Arrange
			const typed = ['7', '', '0', '5'];

			// Act
			const reps = parseSetReps(typed);

			// Assert
			expect(reps).toEqual([7, 5]);
		});

		it('when a value is not a whole number, then it is skipped', () => {
			// Arrange
			const typed = ['7.5', '1e400', '-3', 'abc', '6'];

			// Act
			const reps = parseSetReps(typed);

			// Assert
			expect(reps).toEqual([6]);
		});
	});
});
