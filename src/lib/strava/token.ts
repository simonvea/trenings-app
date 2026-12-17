import { err, ok, type Result } from '../result';

export type Tokens = {
	accessToken: string;
	refreshToken: string;
	// Epoch seconds
	expiresAt: number;
	// Only in the answer to the first authorization, not to a refresh
	athleteId: number | undefined;
};

const REFRESH_MARGIN_SECONDS = 5 * 60;

// Renewed ahead of time so a token does not run out between the check and the upload
export const needsRefresh = (expiresAt: number, nowMs: number): boolean =>
	expiresAt * 1000 - nowMs < REFRESH_MARGIN_SECONDS * 1000;

// The scope comes back on the callback URL, not in the token answer
export const hasWriteScope = (scope: string): boolean =>
	scope.split(',').includes('activity:write');

export const parseTokenResponse = (body: unknown): Result<Tokens, string> => {
	const b = body as Record<string, unknown> | null;
	if (typeof b !== 'object' || b === null) return err('Ugyldig svar fra Strava');
	const { access_token, refresh_token, expires_at, athlete } = b;
	if (
		typeof access_token !== 'string' ||
		typeof refresh_token !== 'string' ||
		typeof expires_at !== 'number'
	)
		return err('Svaret fra Strava mangler tokens');
	const id = (athlete as { id?: unknown } | undefined)?.id;
	return ok({
		accessToken: access_token,
		refreshToken: refresh_token,
		expiresAt: expires_at,
		athleteId: typeof id === 'number' ? id : undefined
	});
};
