import { describe, expect, it } from 'vitest';
import { toIsoDate } from './date';
import { fallbackStartTime, parseStartedAt } from './startedAt';

describe('parseStartedAt', () => {
	describe('given a session completed on 2026-12-01 and a clock at 18:00 that day', () => {
		const completedDate = '2026-12-01';
		const now = new Date(2026, 11, 1, 18, 0);

		it('when the phone sends an earlier time that day, then it is kept as a UTC instant', () => {
			// Arrange
			const sent = new Date(2026, 11, 1, 17, 0).toISOString();

			// Act
			const startedAt = parseStartedAt(sent, completedDate, now);

			// Assert
			expect(startedAt).toBe(sent);
		});

		it.each([[''], ['yesterday'], ['2026-13-45T00:00:00Z']])(
			'when the value is %j, then it is not a time',
			(sent) => {
				// Arrange
				const value = sent;

				// Act
				const startedAt = parseStartedAt(value, completedDate, now);

				// Assert
				expect(startedAt).toBeNull();
			}
		);

		it('when the time is later than now, then it is dropped', () => {
			// Arrange
			const sent = new Date(2026, 11, 1, 19, 0).toISOString();

			// Act
			const startedAt = parseStartedAt(sent, completedDate, now);

			// Assert
			expect(startedAt).toBeNull();
		});

		it('when the time is on another day than the completed date, then it is dropped', () => {
			// Arrange
			const sent = new Date(2026, 10, 30, 17, 0).toISOString();

			// Act
			const startedAt = parseStartedAt(sent, completedDate, now);

			// Assert
			expect(startedAt).toBeNull();
		});
	});
});

describe('fallbackStartTime', () => {
	describe('given sessions completed on 2026-11-13 without a recorded start time', () => {
		const day = '2026-11-13';
		const hoursOfDay = (nth: number): number => fallbackStartTime(day, nth).getHours();

		it('when it is the first of the day, then it starts at noon', () => {
			// Arrange
			const nth = 0;

			// Act
			const hours = hoursOfDay(nth);

			// Assert
			expect(hours).toBe(12);
		});

		it('when it is the second of the day, then it starts an hour later so Strava does not see a duplicate', () => {
			// Arrange
			const nth = 1;

			// Act
			const hours = hoursOfDay(nth);

			// Assert
			expect(hours).toBe(13);
		});

		it('when there are more sessions than hours left in the day, then it stays on the same day', () => {
			// Arrange
			const nth = 30;

			// Act
			const start = fallbackStartTime(day, nth);

			// Assert
			expect(toIsoDate(start)).toBe(day);
		});
	});
});
