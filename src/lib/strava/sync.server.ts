import { err, ok, type Result } from '../result';
import type { StravaClient, StravaError } from './client.server';
import type { StravaStore } from './db.server';
import type { Activity } from './payload';
import { AUTH_ERROR } from './syncView';
import { needsRefresh } from './token';
import type { UploadState } from './upload';

type Deps = {
	store: StravaStore;
	client: Pick<StravaClient, 'refresh' | 'upload' | 'getUpload'>;
	// Builds the activity of a completed session, or says why there is nothing to send
	loadActivity: (sessionId: number) => Result<Activity, string>;
	now: () => number;
	sleep: (ms: number) => Promise<void>;
	log: (message: string) => void;
};

// Strava usually has the activity ready within a couple of seconds. A request on the phone
// should not wait much longer than that; a row still processing is resolved on the next look.
const POLL_ATTEMPTS = 3;
const POLL_DELAY_MS = 2000;

const noConnection: StravaError = { kind: 'auth', message: 'Ikke koblet til Strava' };

export const createSync = ({ store, client, loadActivity, now, sleep, log }: Deps) => {
	// One refresh at a time: Strava rotates the refresh token, so two refreshes with the same
	// old token would leave one of them with a token that no longer works
	let refreshing: Promise<Result<string, StravaError>> | undefined;

	const refreshAccessToken = async (): Promise<Result<string, StravaError>> => {
		// Re-read: a refresh that finished while this one waited has already rotated the token
		const connection = store.getConnection();
		if (!connection) return err(noConnection);
		if (!needsRefresh(connection.expiresAt, now())) return ok(connection.accessToken);
		const tokens = await client.refresh(connection.refreshToken);
		if (!tokens.ok) return tokens;
		store.updateTokens(tokens.value);
		return ok(tokens.value.accessToken);
	};

	const accessToken = (): Promise<Result<string, StravaError>> => {
		const connection = store.getConnection();
		if (!connection) return Promise.resolve(err(noConnection));
		if (!needsRefresh(connection.expiresAt, now()))
			return Promise.resolve(ok(connection.accessToken));
		refreshing ??= refreshAccessToken().finally(() => (refreshing = undefined));
		return refreshing;
	};

	const fail = (sessionId: number, error: StravaError): void =>
		store.markFailed(sessionId, error.kind === 'auth' ? AUTH_ERROR : error.message, now());

	// Records what Strava said and returns whether the upload is settled
	const record = (sessionId: number, state: UploadState): boolean => {
		switch (state.kind) {
			case 'ready':
				store.markDone(sessionId, state.activityId, now());
				return true;
			case 'failed':
				store.markFailed(sessionId, `Strava: ${state.message}`, now());
				return true;
			case 'processing':
				store.markProcessing(sessionId, state.uploadId, now());
				return false;
		}
	};

	const pollUntilSettled = async (
		sessionId: number,
		token: string,
		first: UploadState
	): Promise<void> => {
		let state = first;
		for (let attempt = 0; !record(sessionId, state); attempt++) {
			if (attempt === POLL_ATTEMPTS) return;
			await sleep(POLL_DELAY_MS);
			const next = await client.getUpload(token, state.uploadId);
			// The upload exists on Strava's side; a failed poll must not turn it into a failure
			if (!next.ok) return;
			state = next.value;
		}
	};

	const upload = async (sessionId: number, reclaimStale: boolean): Promise<void> => {
		if (!store.claimUpload(sessionId, now(), { reclaimStale })) return;
		try {
			const activity = loadActivity(sessionId);
			if (!activity.ok) return store.markFailed(sessionId, activity.error, now());

			const token = await accessToken();
			if (!token.ok) return fail(sessionId, token.error);

			const uploaded = await client.upload(token.value, activity.value);
			// Without an answer the upload may or may not have reached Strava; leaving the row as
			// 'uploading' lets the page say it is unconfirmed instead of claiming a failure
			if (!uploaded.ok)
				return uploaded.error.kind === 'network' ? undefined : fail(sessionId, uploaded.error);

			await pollUntilSettled(sessionId, token.value, uploaded.value);
		} catch (e) {
			log(`Strava upload of session ${sessionId} failed: ${e instanceof Error ? e.message : e}`);
			store.markFailed(sessionId, 'Uventet feil', now());
		}
	};

	return {
		// Never throws: it runs after the response is sent, where nobody could handle an error
		syncSession: async (
			sessionId: number,
			{ reclaimStale = false }: { reclaimStale?: boolean } = {}
		): Promise<void> => {
			try {
				await upload(sessionId, reclaimStale);
			} catch (e) {
				log(`Strava sync of session ${sessionId} failed: ${e instanceof Error ? e.message : e}`);
			}
		},

		// One look at an upload Strava was still processing when we stopped waiting
		resolveUpload: async (sessionId: number): Promise<void> => {
			try {
				const row = store.getUpload(sessionId);
				if (row?.status !== 'processing' || row.stravaUploadId === null) return;
				const token = await accessToken();
				if (!token.ok) return;
				const state = await client.getUpload(token.value, row.stravaUploadId);
				if (state.ok) record(sessionId, state.value);
			} catch (e) {
				log(`Strava check of session ${sessionId} failed: ${e instanceof Error ? e.message : e}`);
			}
		}
	};
};

export type StravaSync = ReturnType<typeof createSync>;
