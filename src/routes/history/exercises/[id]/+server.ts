import { sql } from '$lib/server/db';
import { error, json, type RequestHandler } from '@sveltejs/kit';

export const GET: RequestHandler = ({ params }) => {
	const { id } = params;

	if (!id) error(400, 'Need an id');

	const history = sql.all`SELECT *, assistance_work.id AS work_id FROM assistance_work INNER JOIN workout_sessions ON workout_sessions.id = assistance_work.session_id WHERE exercise_id = ${Number(id)} ORDER BY workout_sessions.completed_date DESC, assistance_work.id DESC LIMIT 10`;

	const withRepsPerSet = history.map((work) => ({
		...work,
		repsPerSet: (
			sql.all`SELECT reps FROM assistance_sets WHERE assistance_work_id = ${work.work_id} ORDER BY set_number` as {
				reps: number;
			}[]
		).map(({ reps }) => reps)
	}));

	return json(withRepsPerSet);
};
