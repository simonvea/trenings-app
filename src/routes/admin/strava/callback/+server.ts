import { hasWriteScope } from '$lib/strava/token';
import { STATE_COOKIE, statesMatch } from '$lib/strava/oauthState.server';
import { strava } from '$lib/strava/app.server';
import { redirect } from '@sveltejs/kit';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ url, cookies }) => {
	// Single use: the state is spent on every outcome, so a replayed callback finds none
	const expected = cookies.get(STATE_COOKIE);
	cookies.delete(STATE_COOKIE, { path: '/admin/strava' });

	const back = (problem: string): never => redirect(303, `/admin/strava?feil=${problem}`);

	if (!strava) return back('ikke-satt-opp');
	if (!statesMatch(expected, url.searchParams.get('state'))) return back('ugyldig-state');
	if (url.searchParams.get('error')) return back('avbrutt');

	const code = url.searchParams.get('code');
	const scope = url.searchParams.get('scope') ?? '';
	if (!code) return back('mangler-kode');
	// The user can untick the permission on Strava's page; without it every upload would fail
	if (!hasWriteScope(scope)) return back('mangler-skrivetilgang');

	const tokens = await strava.client.exchangeCode(code);
	if (!tokens.ok) return back('avvist');

	strava.store.saveConnection({ ...tokens.value, scope });
	redirect(303, '/admin/strava?koblet=1');
};
