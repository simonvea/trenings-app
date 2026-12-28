import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { migrate } from './migrations';
import skipSessions from './migrations/017_skip_sessions_of_completed_blocks.sql?raw';
import { insertBlock, insertSession } from './testBlocks';

describe('migration 017', () => {
	it('given a completed and a running block, when applied, then only planned sessions of the completed block are skipped', () => {
		// Arrange
		const db = new DatabaseSync(':memory:');
		migrate(db);
		const finished = insertBlock(db, '2026-01-10');
		const running = insertBlock(db, null);
		insertSession(db, finished, '2026-01-05', 'completed');
		insertSession(db, finished, '2026-01-12', 'planned');
		insertSession(db, running, '2026-01-12', 'planned');

		// Act
		db.exec(skipSessions);

		// Assert
		const statuses = db
			.prepare('SELECT status FROM workout_sessions ORDER BY id')
			.all()
			.map((row) => row.status);
		expect(statuses).toEqual(['completed', 'skipped', 'planned']);
	});
});
