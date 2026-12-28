import { isIsoDate } from '$lib/date';
import { db } from '$lib/server/db';
import { sessionIdOnDate } from '$lib/server/sessionByDate';
import { strava, stravaViewOf } from '$lib/strava/app.server';
import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';

// What the session page polls while an upload is going. Looking is also what settles an upload
// Strava was still processing when the request that sent it stopped waiting.
export const GET: RequestHandler = async ({ params }) => {
	if (!isIsoDate(params.date)) error(404, 'Ugyldig dato');
	const sessionId = sessionIdOnDate(db, params.date);
	if (sessionId === undefined) error(404, 'Fant ikke økta');

	await strava?.sync.resolveUpload(sessionId);
	return json(stravaViewOf(sessionId));
};
