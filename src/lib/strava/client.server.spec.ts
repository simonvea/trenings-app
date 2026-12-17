import { describe, expect, it } from 'vitest';
import { createStravaClient, type FetchLike } from './client.server';
import type { Activity } from './payload';

const config = { clientId: '123', clientSecret: 'shh', redirectUri: 'https://app.test/cb' };

type Call = { url: string; init: RequestInit };
const fakeFetch = (respond: (call: Call) => Response | Promise<Response>) => {
	const calls: Call[] = [];
	const fetch: FetchLike = async (url, init) => {
		const call = { url: String(url), init: init ?? {} };
		calls.push(call);
		return respond(call);
	};
	return { fetch, calls };
};
const json = (body: unknown, status = 200) =>
	new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const activity: Activity = {
	sessionIds: [1],
	liftLabel: 'Knebøy',
	weekName: '5/3/1+',
	name: 'Styrke: Knebøy',
	description: '',
	externalId: 'trenings-app-session-7',
	file: {
		version: '1.0',
		start_time: '2026-12-01T16:00:00.000Z',
		utc_offset: 3600,
		elapsed_time: 60,
		sets: []
	}
};

describe('authorizeUrl', () => {
	it('when built, then it asks for write access and carries the state and redirect', () => {
		// Arrange
		const client = createStravaClient(config, fakeFetch(() => json({})).fetch);

		// Act
		const url = new URL(client.authorizeUrl('abc'));

		// Assert
		expect(url.origin + url.pathname).toBe('https://www.strava.com/oauth/authorize');
		expect(Object.fromEntries(url.searchParams)).toMatchObject({
			client_id: '123',
			redirect_uri: 'https://app.test/cb',
			response_type: 'code',
			scope: 'read,activity:write',
			state: 'abc'
		});
	});
});

describe('exchangeCode and refresh', () => {
	const tokenAnswer = {
		token_type: 'Bearer',
		expires_at: 1_800_000_000,
		refresh_token: 'r2',
		access_token: 'a2',
		athlete: { id: 5 }
	};

	it('when a code is exchanged, then the authorization_code grant is posted to the token endpoint', async () => {
		// Arrange
		const { fetch, calls } = fakeFetch(() => json(tokenAnswer));
		const client = createStravaClient(config, fetch);

		// Act
		const result = await client.exchangeCode('the-code');

		// Assert
		expect(calls[0].url).toBe('https://www.strava.com/oauth/token');
		expect(calls[0].init.method).toBe('POST');
		expect(Object.fromEntries(new URLSearchParams(String(calls[0].init.body)))).toEqual({
			client_id: '123',
			client_secret: 'shh',
			code: 'the-code',
			grant_type: 'authorization_code'
		});
		expect(result).toMatchObject({ ok: true, value: { accessToken: 'a2', athleteId: 5 } });
	});

	it('when a token is refreshed, then the refresh_token grant is posted with the old refresh token', async () => {
		// Arrange
		const { fetch, calls } = fakeFetch(() => json(tokenAnswer));
		const client = createStravaClient(config, fetch);

		// Act
		await client.refresh('old-refresh');

		// Assert
		expect(Object.fromEntries(new URLSearchParams(String(calls[0].init.body)))).toMatchObject({
			grant_type: 'refresh_token',
			refresh_token: 'old-refresh'
		});
	});

	it.each([400, 401])(
		'when Strava answers %s to a refresh, then it is an authorization error',
		async (status) => {
			// Arrange
			const client = createStravaClient(
				config,
				fakeFetch(() => json({ message: 'Bad' }, status)).fetch
			);

			// Act
			const result = await client.refresh('revoked');

			// Assert
			expect(result).toMatchObject({ ok: false, error: { kind: 'auth' } });
		}
	);
});

describe('upload', () => {
	it('when uploading, then a multipart JSON file is posted with the bearer token and no visibility', async () => {
		// Arrange
		const { fetch, calls } = fakeFetch(() =>
			json(
				{
					id: 9,
					error: null,
					status: 'Your activity is still being processed.',
					activity_id: null
				},
				201
			)
		);
		const client = createStravaClient(config, fetch);

		// Act
		const result = await client.upload('token-1', activity);

		// Assert
		const { url, init } = calls[0];
		const form = init.body as FormData;
		expect(url).toBe('https://www.strava.com/api/v3/uploads');
		expect((init.headers as Record<string, string>).Authorization).toBe('Bearer token-1');
		expect(Object.fromEntries([...form.entries()].filter(([key]) => key !== 'file'))).toEqual({
			data_type: 'json',
			sport_type: 'WeightTraining',
			name: 'Styrke: Knebøy',
			external_id: 'trenings-app-session-7'
		});
		expect(JSON.parse(await (form.get('file') as File).text())).toEqual(activity.file);
		expect(result).toEqual({ ok: true, value: { kind: 'processing', uploadId: 9 } });
	});

	it('when the activity has a description, then it is sent', async () => {
		// Arrange
		const { fetch, calls } = fakeFetch(() => json({ id: 9, error: null, activity_id: null }, 201));
		const client = createStravaClient(config, fetch);

		// Act
		await client.upload('t', { ...activity, description: 'Ikke med i loggen: X.' });

		// Assert
		expect((calls[0].init.body as FormData).get('description')).toBe('Ikke med i loggen: X.');
	});

	it.each([
		[401, 'auth'],
		[429, 'rate_limit'],
		[400, 'rejected'],
		[500, 'unexpected']
	])('when Strava answers %s, then the error is %s', async (status, kind) => {
		// Arrange
		const client = createStravaClient(
			config,
			fakeFetch(() => json({ message: 'x' }, status)).fetch
		);

		// Act
		const result = await client.upload('t', activity);

		// Assert
		expect(result).toMatchObject({ ok: false, error: { kind } });
	});

	it('when the request fails before an answer, then it is a network error', async () => {
		// Arrange
		const client = createStravaClient(config, async () => {
			throw new TypeError('fetch failed');
		});

		// Act
		const result = await client.upload('t', activity);

		// Assert
		expect(result).toMatchObject({ ok: false, error: { kind: 'network' } });
	});

	it('when an error is reported, then the message never contains a token or the secret', async () => {
		// Arrange
		const client = createStravaClient(
			config,
			fakeFetch(() => json({ message: 'token-1 shh' }, 400)).fetch
		);

		// Act
		const result = await client.upload('token-1', activity);

		// Assert
		expect(JSON.stringify(result)).not.toMatch(/token-1|shh/);
	});
});

describe('getUpload', () => {
	it('when polling, then the upload is read with the bearer token and its state returned', async () => {
		// Arrange
		const { fetch, calls } = fakeFetch(() =>
			json({ id: 9, error: null, status: 'Your activity is ready.', activity_id: 55 })
		);
		const client = createStravaClient(config, fetch);

		// Act
		const result = await client.getUpload('token-1', 9);

		// Assert
		expect(calls[0].url).toBe('https://www.strava.com/api/v3/uploads/9');
		expect(result).toEqual({ ok: true, value: { kind: 'ready', uploadId: 9, activityId: 55 } });
	});
});

describe('timeouts', () => {
	it('when a request is sent, then it carries a timeout signal', async () => {
		// Arrange
		const { fetch, calls } = fakeFetch(() => json({ id: 1, error: null, activity_id: null }));
		const client = createStravaClient(config, fetch);

		// Act
		await client.getUpload('t', 1);

		// Assert
		expect(calls[0].init.signal).toBeInstanceOf(AbortSignal);
	});
});
