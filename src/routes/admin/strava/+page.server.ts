import { newState, STATE_COOKIE } from '$lib/strava/oauthState.server';
import { strava } from '$lib/strava/app.server';
import { fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';

const STATE_TTL_SECONDS = 10 * 60;

export const load: PageServerLoad = ({ url }) => {
	const connection = strava?.store.getConnection();
	return {
		title: 'Strava',
		configured: strava !== undefined,
		connected: connection !== undefined,
		athleteId: connection?.athleteId,
		problem: url.searchParams.get('feil')
	};
};

export const actions = {
	connect: ({ cookies }) => {
		if (!strava) return fail(404, { stravaError: 'Strava er ikke satt opp' });
		const state = newState();
		cookies.set(STATE_COOKIE, state, {
			path: '/admin/strava',
			httpOnly: true,
			// Strava sends the browser back with a top-level GET, which Strict would not carry
			sameSite: 'lax',
			secure: process.env.NODE_ENV === 'production',
			maxAge: STATE_TTL_SECONDS
		});
		redirect(303, strava.client.authorizeUrl(state));
	},

	disconnect: () => {
		strava?.store.deleteConnection();
		return { disconnected: true };
	}
} satisfies Actions;
