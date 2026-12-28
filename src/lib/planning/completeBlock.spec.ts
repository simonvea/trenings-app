import { beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '$lib/server/db';
import { insertBlock, insertSession } from '$lib/server/testBlocks';
import { completeBlock } from './db.server';

vi.mock('$env/dynamic/private', () => ({ env: { DB_URL: ':memory:' } }));

const blockOf = (cycleId: number): number =>
	(db.prepare('SELECT block_id FROM cycles WHERE id = ?').get(cycleId) as { block_id: number })
		.block_id;

const statusOf = (sessionId: number): string =>
	(
		db.prepare('SELECT status FROM workout_sessions WHERE id = ?').get(sessionId) as {
			status: string;
		}
	).status;

describe('completeBlock', () => {
	describe('given a running block with one session done and one left', () => {
		let cycleId: number;
		let done: number;
		let left: number;

		beforeEach(() => {
			cycleId = insertBlock(db, null);
			done = insertSession(db, cycleId, '2026-01-05', 'completed');
			left = insertSession(db, cycleId, '2026-01-06');
		});

		it('when completed, then the block is completed and the session left is skipped', () => {
			// Act
			completeBlock(blockOf(cycleId));

			// Assert
			const block = db
				.prepare('SELECT completed_date FROM training_blocks WHERE id = ?')
				.get(blockOf(cycleId));
			expect(block?.completed_date).not.toBeNull();
			expect(statusOf(left)).toBe('skipped');
		});

		it('when completed, then the session already done stays completed', () => {
			// Act
			completeBlock(blockOf(cycleId));

			// Assert
			expect(statusOf(done)).toBe('completed');
		});

		it('when another block is completed, then its sessions are untouched', () => {
			// Arrange
			const other = insertBlock(db, null);

			// Act
			completeBlock(blockOf(other));

			// Assert
			expect(statusOf(left)).toBe('planned');
		});
	});
});
