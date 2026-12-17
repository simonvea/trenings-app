import { err, ok, type Result } from '../result';
import type { StravaConfig } from './config.server';
import type { Activity } from './payload';
import { parseTokenResponse, type Tokens } from './token';
import { parseUpload, type UploadState } from './upload';

export type FetchLike = (url: string | URL, init?: RequestInit) => Promise<Response>;

export type StravaError = {
	kind: 'auth' | 'rate_limit' | 'rejected' | 'network' | 'unexpected';
	// Safe to store and show: never built from a request or a response body, which could echo
	// a token
	message: string;
};

const BASE = 'https://www.strava.com';
const REQUEST_TIMEOUT_MS = 10_000;

const failure = (status: number, authStatuses: number[]): StravaError => {
	if (authStatuses.includes(status)) return { kind: 'auth', message: 'Strava avviste tilgangen' };
	if (status === 429)
		return {
			kind: 'rate_limit',
			message: 'Strava tar imot for mange forespørsler, prøv igjen senere'
		};
	if (status >= 400 && status < 500)
		return { kind: 'rejected', message: `Strava avviste forespørselen (${status})` };
	return { kind: 'unexpected', message: `Strava svarte ${status}` };
};

export const createStravaClient = (
	config: StravaConfig,
	fetchImpl: FetchLike,
	timeoutMs = REQUEST_TIMEOUT_MS
) => {
	const send = async (
		url: string,
		init: RequestInit,
		authStatuses: number[]
	): Promise<Result<unknown, StravaError>> => {
		let response: Response;
		try {
			response = await fetchImpl(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
		} catch {
			return err({ kind: 'network', message: 'Fikk ikke kontakt med Strava' });
		}
		if (!response.ok) return err(failure(response.status, authStatuses));
		try {
			return ok(await response.json());
		} catch {
			return err({ kind: 'unexpected', message: 'Uventet svar fra Strava' });
		}
	};

	const token = async (grant: Record<string, string>): Promise<Result<Tokens, StravaError>> => {
		const body = new URLSearchParams({
			client_id: config.clientId,
			client_secret: config.clientSecret,
			...grant
		});
		// A refresh token that was revoked or already used answers 400, not only 401
		const answer = await send(`${BASE}/oauth/token`, { method: 'POST', body }, [400, 401]);
		if (!answer.ok) return answer;
		const tokens = parseTokenResponse(answer.value);
		return tokens.ok ? tokens : err({ kind: 'unexpected', message: tokens.error });
	};

	const uploadState = (body: unknown): Result<UploadState, StravaError> => {
		const state = parseUpload(body);
		return state.ok ? state : err({ kind: 'unexpected', message: state.error });
	};

	const bearer = (accessToken: string) => ({ Authorization: `Bearer ${accessToken}` });

	return {
		authorizeUrl: (state: string): string => {
			const params = new URLSearchParams({
				client_id: config.clientId,
				redirect_uri: config.redirectUri,
				response_type: 'code',
				approval_prompt: 'auto',
				scope: 'read,activity:write',
				state
			});
			return `${BASE}/oauth/authorize?${params}`;
		},

		exchangeCode: (code: string) => token({ code, grant_type: 'authorization_code' }),

		refresh: (refreshToken: string) =>
			token({ refresh_token: refreshToken, grant_type: 'refresh_token' }),

		upload: async (
			accessToken: string,
			{ name, description, externalId, file }: Activity
		): Promise<Result<UploadState, StravaError>> => {
			// No visibility: /uploads ignores it, so the activity follows the account default
			const form = new FormData();
			form.set('data_type', 'json');
			form.set('sport_type', 'WeightTraining');
			form.set('name', name);
			if (description) form.set('description', description);
			form.set('external_id', externalId);
			form.set(
				'file',
				new Blob([JSON.stringify(file)], { type: 'application/json' }),
				'workout.json'
			);
			const answer = await send(
				`${BASE}/api/v3/uploads`,
				{ method: 'POST', headers: bearer(accessToken), body: form },
				[401]
			);
			return answer.ok ? uploadState(answer.value) : answer;
		},

		getUpload: async (
			accessToken: string,
			uploadId: number
		): Promise<Result<UploadState, StravaError>> => {
			const answer = await send(
				`${BASE}/api/v3/uploads/${uploadId}`,
				{ headers: bearer(accessToken) },
				[401]
			);
			return answer.ok ? uploadState(answer.value) : answer;
		}
	};
};

export type StravaClient = ReturnType<typeof createStravaClient>;
