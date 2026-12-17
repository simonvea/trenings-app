import { describe, expect, it } from 'vitest';
import { stravaConfig } from './config.server';

describe('stravaConfig', () => {
	const env = {
		STRAVA_CLIENT_ID: '1',
		STRAVA_CLIENT_SECRET: 'secret',
		STRAVA_REDIRECT_URI: 'https://example.test/admin/strava/callback'
	};

	it('when all three variables are set, then the config is returned', () => {
		// Arrange
		const given = env;

		// Act
		const config = stravaConfig(given);

		// Assert
		expect(config).toEqual({
			clientId: '1',
			clientSecret: 'secret',
			redirectUri: 'https://example.test/admin/strava/callback'
		});
	});

	it.each(['STRAVA_CLIENT_ID', 'STRAVA_CLIENT_SECRET', 'STRAVA_REDIRECT_URI'])(
		'when %s is missing, then Strava sync is off',
		(missing) => {
			// Arrange
			const given = { ...env, [missing]: undefined };

			// Act
			const config = stravaConfig(given);

			// Assert
			expect(config).toBeUndefined();
		}
	);
});
