import { sql } from '$lib/server/db';
import { strava, stravaViewOf } from '$lib/strava/app.server';
import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';

// What the session page polls while an upload is going. Looking is also what settles an upload
// Strava was still processing when the request that sent it stopped waiting.
export const GET: RequestHandler = async ({ params }) => {
	const sessionId = Number(params.id);
	if (!sql.get`SELECT id FROM workout_sessions WHERE id = ${sessionId}`)
		error(404, 'Fant ikke økta');

	await strava?.sync.resolveUpload(sessionId);
	return json(stravaViewOf(sessionId));
};
