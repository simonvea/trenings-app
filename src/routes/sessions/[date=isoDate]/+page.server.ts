import { db } from '$lib/server/db';
import { neighbouringSessions, sessionIdOnDate } from '$lib/server/sessionByDate';
import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ params: { date } }) => {
	const sessionId = sessionIdOnDate(db, date);
	if (sessionId !== undefined) redirect(307, `/sessions/${sessionId}`);

	return { title: 'Økt', ...neighbouringSessions(db, { date }) };
};
