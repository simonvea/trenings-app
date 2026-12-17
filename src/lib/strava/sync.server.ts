import { err, ok, type Result } from '../result';
import type { StravaClient, StravaError } from './client.server';
import type { StravaStore } from './db.server';
import type { Activity } from './payload';
import { uploadPlan, type SendIntent } from './parallel';
import { AUTH_ERROR } from './syncView';
import { needsRefresh } from './token';
import type { UploadState } from './upload';

type Deps = {
	store: StravaStore;
	client: Pick<StravaClient, 'refresh' | 'upload' | 'getUpload'>;
	// Builds one activity from completed sessions, or says why there is nothing to send
	loadActivity: (sessionIds: number[]) => Result<Activity, string>;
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

	const fail = (sessionIds: number[], error: StravaError): void =>
		failAll(sessionIds, error.kind === 'auth' ? AUTH_ERROR : error.message);

	const failAll = (sessionIds: number[], message: string): void =>
		sessionIds.forEach((id) => store.markFailed(id, message, now()));

	// Records what Strava said for every session in the upload and returns whether it is settled
	const record = (sessionIds: number[], state: UploadState): boolean => {
		switch (state.kind) {
			case 'ready':
				sessionIds.forEach((id) => store.markDone(id, state.activityId, now()));
				return true;
			case 'failed':
				failAll(sessionIds, `Strava: ${state.message}`);
				return true;
			case 'processing':
				sessionIds.forEach((id) => store.markProcessing(id, state.uploadId, now()));
				return false;
		}
	};

	const pollUntilSettled = async (
		sessionIds: number[],
		token: string,
		first: UploadState
	): Promise<void> => {
		let state = first;
		for (let attempt = 0; !record(sessionIds, state); attempt++) {
			if (attempt === POLL_ATTEMPTS) return;
			await sleep(POLL_DELAY_MS);
			const next = await client.getUpload(token, state.uploadId);
			// The upload exists on Strava's side; a failed poll must not turn it into a failure
			if (!next.ok) return;
			state = next.value;
		}
	};

	const upload = async (sessionIds: number[], reclaimStale: boolean): Promise<void> => {
		const claimed = sessionIds.filter((id) => store.claimUpload(id, now(), { reclaimStale }));
		if (claimed.length === 0) return;
		// One upload covers all of them, so it is all or nothing
		if (claimed.length < sessionIds.length)
			return failAll(claimed, 'Økta hører til en opplasting som allerede er i gang');
		try {
			const activity = loadActivity(sessionIds);
			if (!activity.ok) return failAll(sessionIds, activity.error);

			const token = await accessToken();
			if (!token.ok) return fail(sessionIds, token.error);

			const uploaded = await client.upload(token.value, activity.value);
			// Without an answer the upload may or may not have reached Strava; leaving the rows as
			// 'uploading' lets the page say it is unconfirmed instead of claiming a failure
			if (!uploaded.ok)
				return uploaded.error.kind === 'network' ? undefined : fail(sessionIds, uploaded.error);

			await pollUntilSettled(sessionIds, token.value, uploaded.value);
		} catch (e) {
			log(
				`Strava upload of sessions ${sessionIds.join(', ')} failed: ${e instanceof Error ? e.message : e}`
			);
			failAll(sessionIds, 'Uventet feil');
		}
	};

	const sync = {
		// Never throws: it runs after the response is sent, where nobody could handle an error.
		// Several sessions go up as one activity.
		syncSessions: async (
			sessionIds: number[],
			{ reclaimStale = false }: { reclaimStale?: boolean } = {}
		): Promise<void> => {
			try {
				await upload(sessionIds, reclaimStale);
			} catch (e) {
				log(
					`Strava sync of sessions ${sessionIds.join(', ')} failed: ${e instanceof Error ? e.message : e}`
				);
			}
		},

		syncSession: (sessionId: number, options: { reclaimStale?: boolean } = {}): Promise<void> =>
			sync.syncSessions([sessionId], options),

		// A session on its way out: held while the session it was done alongside is still open, and
		// sent together with it once that is saved too. Never throws, like syncSessions.
		sendCompleted: async (sessionId: number, intent: SendIntent): Promise<void> => {
			try {
				const linked = store.linkedOf(sessionId);
				if (!linked) return;
				const plan = uploadPlan(linked.self, linked.partner, intent);
				if (plan.kind === 'wait') return;
				// The person pressing the button has seen the upload as unconfirmed and accepts a duplicate
				await sync.syncSessions(plan.ids, { reclaimStale: intent === 'retry-by-user' });
			} catch (e) {
				log(`Strava send of session ${sessionId} failed: ${e instanceof Error ? e.message : e}`);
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
				if (state.ok) record([sessionId], state.value);
			} catch (e) {
				log(`Strava check of session ${sessionId} failed: ${e instanceof Error ? e.message : e}`);
			}
		}
	};
	return sync;
};

export type StravaSync = ReturnType<typeof createSync>;
