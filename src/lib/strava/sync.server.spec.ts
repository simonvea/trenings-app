import { DatabaseSync } from 'node:sqlite';
import { beforeEach, describe, expect, it } from 'vitest';
import { err, ok, type Result } from '../result';
import { migrate } from '../server/migrations';
import type { StravaError } from './client.server';
import { createStravaStore, type StravaStore } from './db.server';
import type { Activity } from './payload';
import { createSync } from './sync.server';
import { AUTH_ERROR } from './syncView';
import type { Tokens } from './token';
import type { UploadState } from './upload';

const NOW = 1_000_000_000_000;
const activity: Activity = {
	sessionIds: [1],
	liftLabel: 'Knebøy',
	weekName: '5/3/1+',
	name: 'Styrke: Knebøy',
	description: '',
	externalId: 'trenings-app-session-1',
	file: { version: '1.0', start_time: '', utc_offset: 0, elapsed_time: 1, sets: [] }
};
const processing: UploadState = { kind: 'processing', uploadId: 9 };
const ready: UploadState = { kind: 'ready', uploadId: 9, activityId: 55 };
const error = (kind: StravaError['kind'], message = 'feil'): Result<never, StravaError> =>
	err({ kind, message });

// Replays the given answers in order and records what was called
const fakeClient = ({
	upload = [ok(processing)],
	getUpload = [],
	refresh = []
}: {
	upload?: Result<UploadState, StravaError>[];
	getUpload?: Result<UploadState, StravaError>[];
	refresh?: Result<Tokens, StravaError>[];
}) => {
	const calls: string[] = [];
	const tokensUsed: string[] = [];
	return {
		calls,
		tokensUsed,
		client: {
			upload: async (token: string) => {
				calls.push('upload');
				tokensUsed.push(token);
				return upload.shift() ?? error('unexpected');
			},
			getUpload: async (token: string) => {
				calls.push('getUpload');
				tokensUsed.push(token);
				return getUpload.shift() ?? ok(processing);
			},
			refresh: async (refreshToken: string) => {
				calls.push(`refresh:${refreshToken}`);
				return refresh.shift() ?? error('auth');
			}
		}
	};
};

describe('createSync', () => {
	let db: DatabaseSync;
	let store: StravaStore;
	let nowMs = NOW;
	const sleeps: number[] = [];

	const sync = (
		client: ReturnType<typeof fakeClient>['client'],
		loaded: Result<Activity, string> = ok(activity)
	) =>
		createSync({
			store,
			client,
			loadActivity: () => loaded,
			now: () => nowMs,
			sleep: async (ms) => void sleeps.push(ms),
			log: () => {}
		});

	beforeEach(() => {
		db = new DatabaseSync(':memory:');
		migrate(db);
		db.exec('PRAGMA foreign_keys = OFF');
		db.exec(
			`INSERT INTO workout_sessions (id, cycle_id, lift_id, week_number_in_cycle, week_template_id, planned_date, status, completed_date)
			 VALUES (1, 1, 1, 1, 1, '2026-01-01', 'completed', '2026-01-01')`
		);
		db.exec('PRAGMA foreign_keys = ON');
		store = createStravaStore(db);
		nowMs = NOW;
		sleeps.length = 0;
		store.saveConnection({
			accessToken: 'access-1',
			refreshToken: 'refresh-1',
			expiresAt: NOW / 1000 + 3600,
			athleteId: 5,
			scope: 'read,activity:write'
		});
		store.enqueue(1, NOW);
	});

	describe('given a queued session and a valid token', () => {
		it('when Strava has the activity ready at once, then the upload is done with its activity id', async () => {
			// Arrange
			const { client } = fakeClient({ upload: [ok(ready)] });

			// Act
			await sync(client).syncSession(1);

			// Assert
			expect(store.getUpload(1)).toMatchObject({ status: 'done', activityId: 55 });
		});

		it('when Strava is still processing, then it is polled until the activity is ready', async () => {
			// Arrange
			const { client, calls } = fakeClient({ getUpload: [ok(processing), ok(ready)] });

			// Act
			await sync(client).syncSession(1);

			// Assert
			expect(calls).toEqual(['upload', 'getUpload', 'getUpload']);
			expect(store.getUpload(1)).toMatchObject({ status: 'done', activityId: 55 });
		});

		it('when it stays processing, then it waits between polls and gives up leaving the row processing', async () => {
			// Arrange
			const { client } = fakeClient({});

			// Act
			await sync(client).syncSession(1);

			// Assert
			expect(store.getUpload(1)).toMatchObject({ status: 'processing', stravaUploadId: 9 });
			expect(sleeps.length).toBeGreaterThan(0);
			expect(sleeps.every((ms) => ms > 0)).toBe(true);
		});

		it('when Strava rejects the file while processing, then the upload failed with its message', async () => {
			// Arrange
			const { client } = fakeClient({
				getUpload: [ok({ kind: 'failed', uploadId: 9, message: 'ugyldig fil' })]
			});

			// Act
			await sync(client).syncSession(1);

			// Assert
			expect(store.getUpload(1)).toMatchObject({ status: 'failed', error: 'Strava: ugyldig fil' });
		});

		it('when the session has nothing to send, then the upload failed without calling Strava', async () => {
			// Arrange
			const { client, calls } = fakeClient({});

			// Act
			await sync(client, err('Ingen sett å sende')).syncSession(1);

			// Assert
			expect(calls).toEqual([]);
			expect(store.getUpload(1)).toMatchObject({ status: 'failed', error: 'Ingen sett å sende' });
		});

		it('when Strava answers with a server error, then the upload failed with the reason', async () => {
			// Arrange
			const { client } = fakeClient({ upload: [error('unexpected', 'Strava svarte 500')] });

			// Act
			await sync(client).syncSession(1);

			// Assert
			expect(store.getUpload(1)).toMatchObject({ status: 'failed', error: 'Strava svarte 500' });
		});

		it('when Strava refuses the token, then the upload failed as an authorization error', async () => {
			// Arrange
			const { client } = fakeClient({ upload: [error('auth')] });

			// Act
			await sync(client).syncSession(1);

			// Assert
			expect(store.getUpload(1)).toMatchObject({ status: 'failed', error: AUTH_ERROR });
		});

		it('when the request fails without an answer, then the upload is left uploading as unconfirmed', async () => {
			// Arrange
			const { client } = fakeClient({ upload: [error('network')] });

			// Act
			await sync(client).syncSession(1);

			// Assert
			expect(store.getUpload(1)?.status).toBe('uploading');
		});

		it('when the session is synced twice at once, then only one upload is made', async () => {
			// Arrange
			const { client, calls } = fakeClient({ upload: [ok(ready), ok(ready)] });
			const s = sync(client);

			// Act
			await Promise.all([s.syncSession(1), s.syncSession(1)]);

			// Assert
			expect(calls.filter((c) => c === 'upload')).toHaveLength(1);
		});

		it('when something unexpected throws, then it does not escape and the upload failed', async () => {
			// Arrange
			const { client } = fakeClient({});
			const s = createSync({
				store,
				client,
				loadActivity: () => {
					throw new Error('boom');
				},
				now: () => nowMs,
				sleep: async () => {},
				log: () => {}
			});

			// Act
			const done = s.syncSession(1);

			// Assert
			await expect(done).resolves.toBeUndefined();
			expect(store.getUpload(1)).toMatchObject({ status: 'failed', error: 'Uventet feil' });
		});

		it('when the session is already done, then nothing is uploaded again', async () => {
			// Arrange
			const { client, calls } = fakeClient({ upload: [ok(ready)] });
			await sync(client).syncSession(1);

			// Act
			await sync(client).syncSession(1, { reclaimStale: true });

			// Assert
			expect(calls.filter((c) => c === 'upload')).toHaveLength(1);
		});
	});

	describe('given two queued sessions that go up as one activity', () => {
		beforeEach(() => {
			db.exec('PRAGMA foreign_keys = OFF');
			db.exec(
				`INSERT INTO workout_sessions (id, cycle_id, lift_id, week_number_in_cycle, week_template_id, planned_date, status, completed_date)
				 VALUES (2, 1, 1, 1, 1, '2026-01-02', 'completed', '2026-01-01')`
			);
			db.exec('PRAGMA foreign_keys = ON');
			store.enqueue(2, NOW);
		});

		it('when synced together, then Strava gets one upload and both sessions point at the activity', async () => {
			// Arrange
			const { client, calls } = fakeClient({ upload: [ok(ready)] });

			// Act
			await sync(client).syncSessions([1, 2]);

			// Assert
			expect(calls.filter((c) => c === 'upload')).toHaveLength(1);
			expect([store.getUpload(1), store.getUpload(2)]).toMatchObject([
				{ status: 'done', activityId: 55 },
				{ status: 'done', activityId: 55 }
			]);
		});

		it('when Strava refuses it, then both sessions failed', async () => {
			// Arrange
			const { client } = fakeClient({ upload: [error('unexpected', 'Strava svarte 500')] });

			// Act
			await sync(client).syncSessions([1, 2]);

			// Assert
			expect([store.getUpload(1)?.status, store.getUpload(2)?.status]).toEqual([
				'failed',
				'failed'
			]);
		});

		it('when one of them is already being uploaded, then nothing is uploaded and the other is not left claimed', async () => {
			// Arrange
			store.claimUpload(2, NOW, { reclaimStale: false });
			const { client, calls } = fakeClient({});

			// Act
			await sync(client).syncSessions([1, 2]);

			// Assert
			expect(calls).toEqual([]);
			expect(store.getUpload(1)?.status).toBe('failed');
		});
	});

	describe('given session 1 completed alongside session 2', () => {
		const sentTogether: number[][] = [];

		const syncing = (client: ReturnType<typeof fakeClient>['client']) =>
			createSync({
				store,
				client,
				loadActivity: (ids) => {
					sentTogether.push(ids);
					return ok(activity);
				},
				now: () => nowMs,
				sleep: async () => {},
				log: () => {}
			});

		const completeSession2 = (): void => {
			db.exec(
				`UPDATE workout_sessions SET status = 'completed', completed_date = '2026-01-01' WHERE id = 2`
			);
			store.enqueue(2, NOW);
		};

		beforeEach(() => {
			sentTogether.length = 0;
			db.exec('PRAGMA foreign_keys = OFF');
			db.exec(
				`INSERT INTO workout_sessions (id, cycle_id, lift_id, week_number_in_cycle, week_template_id, planned_date, status)
				 VALUES (2, 1, 1, 1, 1, '2026-01-02', 'planned')`
			);
			db.exec('PRAGMA foreign_keys = ON');
			db.exec('UPDATE workout_sessions SET parallel_session_id = 2 WHERE id = 1');
		});

		it('when session 1 is sent on completion and session 2 is still open, then nothing is uploaded and it stays pending', async () => {
			// Arrange
			const { client, calls } = fakeClient({ upload: [ok(ready)] });

			// Act
			await syncing(client).sendCompleted(1, 'completion');

			// Assert
			expect(calls).toEqual([]);
			expect(store.getUpload(1)?.status).toBe('pending');
		});

		it('when session 2 is then completed, then both go up as one activity', async () => {
			// Arrange
			const { client, calls } = fakeClient({ upload: [ok(ready)] });
			completeSession2();

			// Act
			await syncing(client).sendCompleted(2, 'completion');

			// Assert
			expect(sentTogether).toEqual([[1, 2]]);
			expect(calls.filter((c) => c === 'upload')).toHaveLength(1);
			expect([store.getUpload(1)?.status, store.getUpload(2)?.status]).toEqual(['done', 'done']);
		});

		it('when the person sends session 1 while session 2 is still open, then it goes up by itself', async () => {
			// Arrange
			const { client } = fakeClient({ upload: [ok(ready)] });

			// Act
			await syncing(client).sendCompleted(1, 'retry-by-user');

			// Assert
			expect(sentTogether).toEqual([[1]]);
			expect(store.getUpload(1)?.status).toBe('done');
		});

		it('when the earlier attempt is retried after session 2 was completed, then the pair is sent, not session 1 alone', async () => {
			// Arrange
			const { client } = fakeClient({ upload: [ok(ready)] });
			completeSession2();

			// Act
			await syncing(client).sendCompleted(1, 'completion');

			// Assert
			expect(sentTogether).toEqual([[1, 2]]);
		});

		it('when session 2 was already sent on its own, then session 1 goes up by itself', async () => {
			// Arrange
			const { client } = fakeClient({ upload: [ok(ready)] });
			completeSession2();
			store.claimUpload(2, NOW, { reclaimStale: false });
			store.markDone(2, 77, NOW);

			// Act
			await syncing(client).sendCompleted(1, 'completion');

			// Assert
			expect(sentTogether).toEqual([[1]]);
		});

		it('when the link points both ways, then completing either still sends the pair once', async () => {
			// Arrange
			const { client, calls } = fakeClient({ upload: [ok(ready)] });
			completeSession2();
			db.exec('UPDATE workout_sessions SET parallel_session_id = 1 WHERE id = 2');

			// Act
			await syncing(client).sendCompleted(2, 'completion');
			await syncing(client).sendCompleted(1, 'completion');

			// Assert
			expect(calls.filter((c) => c === 'upload')).toHaveLength(1);
			expect(sentTogether).toEqual([[1, 2]]);
		});

		it('when the pair failed, then retrying from either session sends both again', async () => {
			// Arrange
			const { client } = fakeClient({
				upload: [error('unexpected', 'Strava svarte 500'), ok(ready)]
			});
			completeSession2();
			await syncing(client).sendCompleted(2, 'completion');

			// Act
			await syncing(client).sendCompleted(1, 'retry-by-user');

			// Assert
			expect(sentTogether).toEqual([
				[1, 2],
				[1, 2]
			]);
			expect([store.getUpload(1)?.status, store.getUpload(2)?.status]).toEqual(['done', 'done']);
		});
	});

	describe('given a token that is about to expire', () => {
		beforeEach(() => {
			store.updateTokens({
				accessToken: 'access-old',
				refreshToken: 'refresh-1',
				expiresAt: NOW / 1000 + 10,
				athleteId: undefined
			});
		});

		const newTokens: Tokens = {
			accessToken: 'access-2',
			refreshToken: 'refresh-2',
			expiresAt: NOW / 1000 + 21600,
			athleteId: undefined
		};

		it('when syncing, then the token is refreshed, the rotated refresh token stored and the new token used', async () => {
			// Arrange
			const { client, tokensUsed } = fakeClient({ refresh: [ok(newTokens)], upload: [ok(ready)] });

			// Act
			await sync(client).syncSession(1);

			// Assert
			expect(store.getConnection()).toMatchObject({
				accessToken: 'access-2',
				refreshToken: 'refresh-2'
			});
			expect(tokensUsed).toEqual(['access-2']);
		});

		it('when two sessions sync at once, then the token is refreshed once and the old refresh token is not reused', async () => {
			// Arrange
			db.exec('PRAGMA foreign_keys = OFF');
			db.exec(
				`INSERT INTO workout_sessions (id, cycle_id, lift_id, week_number_in_cycle, week_template_id, planned_date, status, completed_date)
				 VALUES (2, 1, 1, 1, 1, '2026-01-02', 'completed', '2026-01-02')`
			);
			db.exec('PRAGMA foreign_keys = ON');
			store.enqueue(2, NOW);
			const { client, calls } = fakeClient({
				refresh: [ok(newTokens)],
				upload: [ok(ready), ok(ready)]
			});
			const s = sync(client);

			// Act
			await Promise.all([s.syncSession(1), s.syncSession(2)]);

			// Assert
			expect(calls.filter((c) => c.startsWith('refresh'))).toEqual(['refresh:refresh-1']);
		});

		it('when the refresh token is refused, then the upload failed as an authorization error', async () => {
			// Arrange
			const { client, calls } = fakeClient({ refresh: [error('auth')] });

			// Act
			await sync(client).syncSession(1);

			// Assert
			expect(calls).toEqual(['refresh:refresh-1']);
			expect(store.getUpload(1)).toMatchObject({ status: 'failed', error: AUTH_ERROR });
		});
	});

	describe('given there is no connection', () => {
		it('when syncing, then the upload failed as an authorization error', async () => {
			// Arrange
			store.deleteConnection();
			const { client, calls } = fakeClient({});

			// Act
			await sync(client).syncSession(1);

			// Assert
			expect(calls).toEqual([]);
			expect(store.getUpload(1)).toMatchObject({ status: 'failed', error: AUTH_ERROR });
		});
	});

	describe('given an upload Strava was still processing', () => {
		beforeEach(async () => {
			await sync(fakeClient({}).client).syncSession(1);
		});

		it('when resolved and the activity is ready, then it is done', async () => {
			// Arrange
			const { client } = fakeClient({ getUpload: [ok(ready)] });

			// Act
			await sync(client).resolveUpload(1);

			// Assert
			expect(store.getUpload(1)).toMatchObject({ status: 'done', activityId: 55 });
		});

		it('when resolved and it is still processing, then the row is left as it is', async () => {
			// Arrange
			const { client } = fakeClient({ getUpload: [ok(processing)] });

			// Act
			await sync(client).resolveUpload(1);

			// Assert
			expect(store.getUpload(1)?.status).toBe('processing');
		});

		it('when resolving a session that is not processing, then Strava is not called', async () => {
			// Arrange
			store.markFailed(1, 'x', nowMs);
			const { client, calls } = fakeClient({});

			// Act
			await sync(client).resolveUpload(1);

			// Assert
			expect(calls).toEqual([]);
		});
	});
});
