import { DatabaseSync } from 'node:sqlite';
import { beforeEach, describe, expect, it } from 'vitest';
import { migrate } from '../server/migrations';
import { createStravaStore, type StravaStore } from './db.server';
import { STALE_UPLOAD_MS } from './syncView';

const NOW = 10_000_000;

describe('strava store', () => {
	let db: DatabaseSync;
	let store: StravaStore;

	beforeEach(() => {
		db = new DatabaseSync(':memory:');
		migrate(db);
		db.exec('PRAGMA foreign_keys = OFF');
		for (const id of [1, 2]) {
			db.exec(
				`INSERT INTO workout_sessions (id, cycle_id, lift_id, week_number_in_cycle, week_template_id, planned_date, status, completed_date)
				 VALUES (${id}, 1, 1, 1, 1, '2026-01-0${id}', 'completed', '2026-01-0${id}')`
			);
		}
		db.exec('PRAGMA foreign_keys = ON');
		store = createStravaStore(db);
	});

	describe('given a connection', () => {
		const tokens = { accessToken: 'a', refreshToken: 'r', expiresAt: 100, athleteId: 5 };

		it('when saved twice, then there is still one connection holding the latest tokens', () => {
			// Arrange
			store.saveConnection({ ...tokens, scope: 'read,activity:write' });

			// Act
			store.saveConnection({ ...tokens, accessToken: 'a2', scope: 'read,activity:write' });

			// Assert
			expect(store.getConnection()).toMatchObject({ accessToken: 'a2', athleteId: 5 });
		});

		it('when the tokens are refreshed, then the athlete and scope are kept', () => {
			// Arrange
			store.saveConnection({ ...tokens, scope: 'read,activity:write' });

			// Act
			store.updateTokens({
				accessToken: 'a3',
				refreshToken: 'r3',
				expiresAt: 300,
				athleteId: undefined
			});

			// Assert
			expect(store.getConnection()).toEqual({
				athleteId: 5,
				accessToken: 'a3',
				refreshToken: 'r3',
				expiresAt: 300,
				scope: 'read,activity:write'
			});
		});

		it('when disconnected, then there is no connection', () => {
			// Arrange
			store.saveConnection({ ...tokens, scope: 'read,activity:write' });

			// Act
			store.deleteConnection();

			// Assert
			expect(store.getConnection()).toBeUndefined();
		});
	});

	describe('given a session queued for upload', () => {
		beforeEach(() => store.enqueue(1, NOW));

		it('when it is queued again, then the existing row is untouched', () => {
			// Arrange
			store.claimUpload(1, NOW, { reclaimStale: false });

			// Act
			store.enqueue(1, NOW + 1);

			// Assert
			expect(store.getUpload(1)?.status).toBe('uploading');
		});

		it('when it is claimed, then it is uploading and counts an attempt', () => {
			// Arrange
			const before = store.getUpload(1);

			// Act
			const claimed = store.claimUpload(1, NOW, { reclaimStale: false });

			// Assert
			expect(before?.status).toBe('pending');
			expect(claimed).toBe(true);
			expect(store.getUpload(1)).toMatchObject({ status: 'uploading', attempts: 1 });
		});

		it('when it is claimed twice, then only the first claim wins', () => {
			// Arrange
			store.claimUpload(1, NOW, { reclaimStale: false });

			// Act
			const second = store.claimUpload(1, NOW, { reclaimStale: false });

			// Assert
			expect(second).toBe(false);
		});

		it('when the upload failed, then it can be claimed again', () => {
			// Arrange
			store.claimUpload(1, NOW, { reclaimStale: false });
			store.markFailed(1, 'Strava svarte 500', NOW);

			// Act
			const claimed = store.claimUpload(1, NOW, { reclaimStale: false });

			// Assert
			expect(claimed).toBe(true);
			expect(store.getUpload(1)).toMatchObject({ attempts: 2, error: null });
		});

		it('when the upload is done, then it cannot be claimed again', () => {
			// Arrange
			store.claimUpload(1, NOW, { reclaimStale: false });
			store.markDone(1, 99, NOW);

			// Act
			const claimed = store.claimUpload(1, NOW, { reclaimStale: true });

			// Assert
			expect(claimed).toBe(false);
		});

		it('when an upload has been stuck for longer than a request, then only an explicit retry reclaims it', () => {
			// Arrange
			store.claimUpload(1, NOW, { reclaimStale: false });
			const later = NOW + STALE_UPLOAD_MS + 1;

			// Act
			const automatic = store.claimUpload(1, later, { reclaimStale: false });
			const explicit = store.claimUpload(1, later, { reclaimStale: true });

			// Assert
			expect([automatic, explicit]).toEqual([false, true]);
		});

		it('when an upload is in flight, then even an explicit retry does not reclaim it', () => {
			// Arrange
			store.claimUpload(1, NOW, { reclaimStale: false });

			// Act
			const explicit = store.claimUpload(1, NOW + 1000, { reclaimStale: true });

			// Assert
			expect(explicit).toBe(false);
		});

		it('when a slow poll reports processing after the upload is done, then it stays done', () => {
			// Arrange
			store.claimUpload(1, NOW, { reclaimStale: false });
			store.markDone(1, 99, NOW);

			// Act
			store.markProcessing(1, 18291, NOW + 1);

			// Assert
			expect(store.getUpload(1)?.status).toBe('done');
		});

		it('when Strava is still processing, then the upload id is kept and the row can be resolved later', () => {
			// Arrange
			store.claimUpload(1, NOW, { reclaimStale: false });

			// Act
			store.markProcessing(1, 18291, NOW);

			// Assert
			expect(store.getUpload(1)).toMatchObject({ status: 'processing', stravaUploadId: 18291 });
		});
	});

	describe('given completed sessions', () => {
		it('when listing the unsent, then only those without an upload row are returned in date order', () => {
			// Arrange
			store.enqueue(2, NOW);

			// Act
			const unsent = store.unsentSessions({}).map((s) => s.id);

			// Assert
			expect(unsent).toEqual([1]);
		});

		it('when listing since a date, then older sessions are left out', () => {
			// Arrange
			const since = '2026-01-02';

			// Act
			const unsent = store.unsentSessions({ since }).map((s) => s.id);

			// Assert
			expect(unsent).toEqual([2]);
		});
	});
	describe('given sessions done alongside each other', () => {
		beforeEach(() => {
			db.exec(`UPDATE workout_sessions SET parallel_session_id = 2 WHERE id = 1`);
			store.enqueue(1, NOW);
		});

		it('when looking up the session that holds the link, then its partner is the one it points at', () => {
			// Arrange
			const sessionId = 1;

			// Act
			const linked = store.linkedOf(sessionId);

			// Assert
			expect(linked?.self).toMatchObject({ id: 1, upload: 'pending', completed: true });
			expect(linked?.partner).toMatchObject({ id: 2, upload: undefined });
		});

		it('when looking up the session the link points at, then its partner is the one holding it', () => {
			// Arrange
			const sessionId = 2;

			// Act
			const linked = store.linkedOf(sessionId);

			// Assert
			expect(linked?.partner).toMatchObject({ id: 1, upload: 'pending' });
		});

		it('when both point at each other, then each has the other as its partner', () => {
			// Arrange
			db.exec(`UPDATE workout_sessions SET parallel_session_id = 1 WHERE id = 2`);

			// Act
			const first = store.linkedOf(1);
			const second = store.linkedOf(2);

			// Assert
			expect([first?.partner?.id, second?.partner?.id]).toEqual([2, 1]);
		});

		it('when the session is not linked and nothing points at it, then it has no partner', () => {
			// Arrange
			db.exec(`UPDATE workout_sessions SET parallel_session_id = NULL`);

			// Act
			const linked = store.linkedOf(1);

			// Assert
			expect(linked?.partner).toBeUndefined();
		});

		it('when asking for the lift of a session, then its name is returned', () => {
			// Arrange
			const lift = db.prepare('SELECT name FROM lifts WHERE id = 1').get() as { name: string };

			// Act
			const name = store.liftNameOf(1);

			// Assert
			expect(name).toBe(lift.name);
		});

		it('when the session does not exist, then there is nothing', () => {
			// Arrange
			const sessionId = 99;

			// Act
			const linked = store.linkedOf(sessionId);

			// Assert
			expect(linked).toBeUndefined();
		});
	});
});
