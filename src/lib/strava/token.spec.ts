import { describe, expect, it } from 'vitest';
import { hasWriteScope, needsRefresh, parseTokenResponse } from './token';

describe('needsRefresh', () => {
	describe('given a token that expires at 10_000 seconds', () => {
		it('when it is far from expiring, then it is used as it is', () => {
			// Arrange
			const nowMs = 1_000 * 1000;

			// Act
			const refresh = needsRefresh(10_000, nowMs);

			// Assert
			expect(refresh).toBe(false);
		});

		it('when it expires within the next five minutes, then it is renewed first', () => {
			// Arrange
			const nowMs = (10_000 - 299) * 1000;

			// Act
			const refresh = needsRefresh(10_000, nowMs);

			// Assert
			expect(refresh).toBe(true);
		});
	});
});

describe('hasWriteScope', () => {
	it.each([
		['read,activity:write', true],
		['activity:write,read', true],
		['read', false],
		['read,activity:read', false],
		['', false]
	])('when the granted scope is %j, then write access is %s', (scope, expected) => {
		// Arrange
		const granted = scope;

		// Act
		const result = hasWriteScope(granted);

		// Assert
		expect(result).toBe(expected);
	});
});

describe('parseTokenResponse', () => {
	it('when Strava answers with tokens, then they are returned with the athlete', () => {
		// Arrange
		const body = {
			token_type: 'Bearer',
			expires_at: 1_800_000_000,
			expires_in: 21600,
			refresh_token: 'refresh-1',
			access_token: 'access-1',
			athlete: { id: 42 }
		};

		// Act
		const result = parseTokenResponse(body);

		// Assert
		expect(result).toEqual({
			ok: true,
			value: {
				accessToken: 'access-1',
				refreshToken: 'refresh-1',
				expiresAt: 1_800_000_000,
				athleteId: 42
			}
		});
	});

	it('when a refresh answers without an athlete, then the athlete is left out', () => {
		// Arrange
		const body = { expires_at: 1, refresh_token: 'r', access_token: 'a' };

		// Act
		const result = parseTokenResponse(body);

		// Assert
		expect(result).toEqual({
			ok: true,
			value: { accessToken: 'a', refreshToken: 'r', expiresAt: 1, athleteId: undefined }
		});
	});

	it.each([[null], [{}], [{ access_token: 'a', refresh_token: 'r' }], ['text']])(
		'when the body is %j, then it is rejected',
		(body) => {
			// Arrange
			const answer = body;

			// Act
			const result = parseTokenResponse(answer);

			// Assert
			expect(result.ok).toBe(false);
		}
	);
});
