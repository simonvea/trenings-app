import { describe, expect, it } from 'vitest';
import { parseStartedAt } from './startedAt';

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
