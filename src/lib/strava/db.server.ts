import type { DatabaseSync } from 'node:sqlite';
import type { UnsentSession } from './backfillGroups';
import type { Linked } from './parallel';
import { STALE_UPLOAD_MS, type UploadRow, type UploadStatus } from './syncView';
import type { Tokens } from './token';

export type Connection = {
	athleteId: number;
	accessToken: string;
	refreshToken: string;
	// Epoch seconds
	expiresAt: number;
	scope: string;
};

export type StoredUpload = UploadRow & { attempts: number; stravaUploadId: number | null };

type UploadDb = {
	status: UploadStatus;
	activity_id: number | null;
	error: string | null;
	updated_at: number;
	attempts: number;
	strava_upload_id: number | null;
};

// Takes the connection rather than using the app's, so the backfill script and the tests can
// point it at any database
export const createStravaStore = (db: DatabaseSync) => ({
	getConnection: (): Connection | undefined => {
		const row = db.prepare('SELECT * FROM strava_connection WHERE id = 1').get() as
			| {
					athlete_id: number;
					access_token: string;
					refresh_token: string;
					expires_at: number;
					scope: string;
			  }
			| undefined;
		return (
			row && {
				athleteId: row.athlete_id,
				accessToken: row.access_token,
				refreshToken: row.refresh_token,
				expiresAt: row.expires_at,
				scope: row.scope
			}
		);
	},

	saveConnection: (tokens: Tokens & { scope: string }): void => {
		db.prepare(
			`INSERT INTO strava_connection (id, athlete_id, access_token, refresh_token, expires_at, scope)
			 VALUES (1, ?, ?, ?, ?, ?)
			 ON CONFLICT (id) DO UPDATE SET athlete_id = excluded.athlete_id,
			   access_token = excluded.access_token, refresh_token = excluded.refresh_token,
			   expires_at = excluded.expires_at, scope = excluded.scope`
		).run(
			tokens.athleteId ?? 0,
			tokens.accessToken,
			tokens.refreshToken,
			tokens.expiresAt,
			tokens.scope
		);
	},

	// The refresh token rotates: the old one stops working once the new one is issued
	updateTokens: (tokens: Tokens): void => {
		db.prepare(
			'UPDATE strava_connection SET access_token = ?, refresh_token = ?, expires_at = ? WHERE id = 1'
		).run(tokens.accessToken, tokens.refreshToken, tokens.expiresAt);
	},

	deleteConnection: (): void => {
		db.prepare('DELETE FROM strava_connection WHERE id = 1').run();
	},

	enqueue: (sessionId: number, nowMs: number): void => {
		db.prepare(
			`INSERT OR IGNORE INTO strava_uploads (session_id, status, updated_at) VALUES (?, 'pending', ?)`
		).run(sessionId, nowMs);
	},

	getUpload: (sessionId: number): StoredUpload | undefined => {
		const row = db.prepare('SELECT * FROM strava_uploads WHERE session_id = ?').get(sessionId) as
			| UploadDb
			| undefined;
		return (
			row && {
				status: row.status,
				activityId: row.activity_id,
				error: row.error,
				updatedAt: row.updated_at,
				attempts: row.attempts,
				stravaUploadId: row.strava_upload_id
			}
		);
	},

	// A single UPDATE decides the winner, so two requests for one session cannot both upload.
	// An 'uploading' row that outlived a request may have reached Strava, so only an explicit
	// retry takes it over: that is the user accepting a possible duplicate.
	claimUpload: (sessionId: number, nowMs: number, { reclaimStale }: { reclaimStale: boolean }) => {
		const staleBefore = nowMs - STALE_UPLOAD_MS;
		const { changes } = db
			.prepare(
				`UPDATE strava_uploads
				 SET status = 'uploading', attempts = attempts + 1, error = NULL, updated_at = ?
				 WHERE session_id = ?
				   AND (status IN ('pending', 'failed') OR (? AND status = 'uploading' AND updated_at < ?))`
			)
			.run(nowMs, sessionId, reclaimStale ? 1 : 0, staleBefore);
		return changes === 1;
	},

	// Only while the upload is still open: a slow poll must not undo a result already recorded
	markProcessing: (sessionId: number, stravaUploadId: number, nowMs: number): void => {
		db.prepare(
			`UPDATE strava_uploads SET status = 'processing', strava_upload_id = ?, updated_at = ?
			 WHERE session_id = ? AND status IN ('uploading', 'processing')`
		).run(stravaUploadId, nowMs, sessionId);
	},

	markDone: (sessionId: number, activityId: number, nowMs: number): void => {
		db.prepare(
			`UPDATE strava_uploads SET status = 'done', activity_id = ?, error = NULL, updated_at = ? WHERE session_id = ?`
		).run(activityId, nowMs, sessionId);
	},

	markFailed: (sessionId: number, error: string, nowMs: number): void => {
		db.prepare(
			`UPDATE strava_uploads SET status = 'failed', error = ?, updated_at = ? WHERE session_id = ?`
		).run(error, nowMs, sessionId);
	},

	// The session and the one it was done alongside. The link is recorded on whichever finished
	// last, so it is followed in both directions.
	linkedOf: (sessionId: number): { self: Linked; partner: Linked | undefined } | undefined => {
		type Row = {
			id: number;
			status: string;
			completed_date: string | null;
			started_at: string | null;
			parallel_session_id: number | null;
			upload: UploadStatus | null;
		};
		const load = (id: number): Row | undefined =>
			db
				.prepare(
					`SELECT s.id, s.status, s.completed_date, s.started_at, s.parallel_session_id, u.status AS upload
					 FROM workout_sessions s LEFT JOIN strava_uploads u ON u.session_id = s.id
					 WHERE s.id = ?`
				)
				.get(id) as Row | undefined;
		const linkedFrom = (row: Row): Linked => ({
			id: row.id,
			completed: row.status === 'completed',
			completedDate: row.completed_date,
			startedAt: row.started_at,
			upload: row.upload ?? undefined
		});

		const self = load(sessionId);
		if (!self) return undefined;
		const partnerId =
			self.parallel_session_id ??
			(
				db
					.prepare(
						'SELECT id FROM workout_sessions WHERE parallel_session_id = ? ORDER BY id LIMIT 1'
					)
					.get(sessionId) as { id: number } | undefined
			)?.id;
		const partner = partnerId === undefined ? undefined : load(partnerId);
		return { self: linkedFrom(self), partner: partner && linkedFrom(partner) };
	},

	liftNameOf: (sessionId: number): string | undefined =>
		(
			db
				.prepare(
					'SELECT l.name FROM workout_sessions s JOIN lifts l ON l.id = s.lift_id WHERE s.id = ?'
				)
				.get(sessionId) as { name: string } | undefined
		)?.name,

	unsentSessions: ({ since }: { since?: string }): UnsentSession[] =>
		(
			db
				.prepare(
					`SELECT s.id, s.completed_date, s.started_at FROM workout_sessions s
					 LEFT JOIN strava_uploads u ON u.session_id = s.id
					 WHERE s.status = 'completed' AND u.session_id IS NULL AND s.completed_date >= ?
					 ORDER BY s.completed_date, s.id`
				)
				.all(since ?? '') as { id: number; completed_date: string; started_at: string | null }[]
		).map((row) => ({ id: row.id, completedDate: row.completed_date, startedAt: row.started_at }))
});

export type StravaStore = ReturnType<typeof createStravaStore>;
