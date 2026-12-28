import { DatabaseSync } from 'node:sqlite';
import { beforeEach, describe, expect, it } from 'vitest';
import { migrate } from './migrations';
import { neighbouringSessions, sessionIdOnDate } from './sessionByDate';
import { insertBlock, insertSession } from './testBlocks';

describe('sessions by date', () => {
	let db: DatabaseSync;

	beforeEach(() => {
		db = new DatabaseSync(':memory:');
		migrate(db);
	});

	describe('given a completed block and the running block that replaced it', () => {
		let finished: number;
		let running: number;

		beforeEach(() => {
			running = insertBlock(db, null);
			finished = insertBlock(db, '2026-01-10');
		});

		it('when both have a session on the date, then the running block wins', () => {
			// Arrange
			const expected = insertSession(db, running, '2026-01-12');
			insertSession(db, finished, '2026-01-12', 'completed');

			// Act
			const id = sessionIdOnDate(db, '2026-01-12');

			// Assert
			expect(id).toBe(expected);
		});

		it('when the only session on the date was skipped, then there is no session', () => {
			// Arrange
			insertSession(db, finished, '2026-01-13', 'skipped');

			// Act
			const id = sessionIdOnDate(db, '2026-01-13');

			// Assert
			expect(id).toBeUndefined();
		});

		it('when only the completed block has a completed session on the date, then that is the session', () => {
			// Arrange
			const expected = insertSession(db, finished, '2026-01-05', 'completed');

			// Act
			const id = sessionIdOnDate(db, '2026-01-05');

			// Assert
			expect(id).toBe(expected);
		});

		it('when looking around a rest day, then skipped sessions are passed over', () => {
			// Arrange
			const previous = insertSession(db, finished, '2026-01-05', 'completed');
			insertSession(db, finished, '2026-01-08', 'skipped');
			insertSession(db, finished, '2026-01-13', 'skipped');
			const next = insertSession(db, running, '2026-01-15');

			// Act
			const neighbours = neighbouringSessions(db, { date: '2026-01-12' });

			// Assert
			expect(neighbours).toEqual({ previousId: previous, nextId: next });
		});

		it('when two sessions share a date, then stepping forward and back visits both', () => {
			// Arrange
			const first = insertSession(db, running, '2026-01-12');
			const second = insertSession(db, finished, '2026-01-12', 'completed');

			// Act
			const fromFirst = neighbouringSessions(db, { date: '2026-01-12', id: first });
			const fromSecond = neighbouringSessions(db, { date: '2026-01-12', id: second });

			// Assert
			expect(fromFirst).toEqual({ previousId: undefined, nextId: second });
			expect(fromSecond).toEqual({ previousId: first, nextId: undefined });
		});
	});
});
