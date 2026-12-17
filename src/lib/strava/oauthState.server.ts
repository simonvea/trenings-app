import { randomBytes, timingSafeEqual } from 'node:crypto';

export const STATE_COOKIE = 'strava_oauth_state';

export const newState = (): string => randomBytes(24).toString('hex');

// Ties the callback to the browser that started the connection, so a link from someone else
// cannot connect their Strava account here. timingSafeEqual throws on different lengths.
export const statesMatch = (
	expected: string | undefined,
	received: string | null | undefined
): boolean => {
	if (!expected || !received) return false;
	const a = Buffer.from(expected);
	const b = Buffer.from(received);
	return a.length === b.length && timingSafeEqual(a, b);
};
