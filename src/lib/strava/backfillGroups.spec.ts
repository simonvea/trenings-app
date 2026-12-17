import { describe, expect, it } from 'vitest';
import { groupForBackfill, type UnsentSession } from './backfillGroups';

const session = (
	id: number,
	completedDate: string,
	startedAt: string | null = null
): UnsentSession => ({
	id,
	completedDate,
	startedAt
});

describe('groupForBackfill', () => {
	describe('given sessions without a recorded start time', () => {
		it('when two were completed the same day, then they are one group in the order logged', () => {
			// Arrange
			const sessions = [session(24, '2026-11-13'), session(23, '2026-11-13')];

			// Act
			const groups = groupForBackfill(sessions);

			// Assert
			expect(groups).toEqual([[23, 24]]);
		});

		it('when they were completed on different days, then each is its own group', () => {
			// Arrange
			const sessions = [session(1, '2026-11-12'), session(2, '2026-11-13')];

			// Act
			const groups = groupForBackfill(sessions);

			// Assert
			expect(groups).toEqual([[1], [2]]);
		});
	});

	describe('given a session with a recorded start time', () => {
		it('when another session was completed the same day, then they stay apart since they may be hours apart', () => {
			// Arrange
			const sessions = [
				session(1, '2026-11-13', '2026-11-13T07:00:00.000Z'),
				session(2, '2026-11-13')
			];

			// Act
			const groups = groupForBackfill(sessions);

			// Assert
			expect(groups).toEqual([[1], [2]]);
		});
	});

	it('when the groups are listed, then the earliest day comes first', () => {
		// Arrange
		const sessions = [session(5, '2026-11-20'), session(1, '2026-11-13'), session(2, '2026-11-13')];

		// Act
		const groups = groupForBackfill(sessions);

		// Assert
		expect(groups).toEqual([[1, 2], [5]]);
	});
});
