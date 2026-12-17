import type { DatabaseSync } from 'node:sqlite';
import { evenSplit } from '../assistanceSets';
import { plannedMainSets } from '../mainSets';
import { err, ok, type Result } from '../result';
import { fallbackStartTime } from '../startedAt';
import { supplementalWeight } from '../supplemental';
import { buildActivity, combineActivities, type Activity, type ActivityInput } from './payload';

type SessionRow = {
	status: string;
	completed_date: string | null;
	started_at: string | null;
	notes: string | null;
	duration_seconds: number | null;
	liftName: string;
	weekName: string;
	current_training_max: number;
	set_1_percentage: number;
	set_1_reps: number;
	set_2_percentage: number;
	set_2_reps: number;
	set_3_percentage: number;
	set_3_reps: number;
	set_4_percentage: number | null;
	set_4_reps: number | null;
	sets: number | null;
	reps: number | null;
	weight_calculation: 'first_set' | 'second_set' | 'fixed_percentage' | 'custom' | null;
	fixed_percentage: number | null;
};

type MainWorkRow = {
	set_number: number;
	actual_weight: number | null;
	actual_reps: number | null;
	supplemental_done: number;
	training_max: number | null;
};

type AssistanceRow = {
	id: number;
	name: string;
	sets: number | null;
	reps: number | null;
	weight: number | null;
};

// Rebuilds what was done from the plan: only the top set and the assistance are stored per set.
// Sets before the top set, and the supplemental, count as done as planned, which is how the
// session page treats them too.
export const loadActivityInput = (
	db: DatabaseSync,
	sessionId: number
): Result<ActivityInput, string> => {
	const session = db
		.prepare(
			`SELECT s.status, s.completed_date, s.started_at, s.notes, s.duration_seconds,
			   lifts.name AS liftName, week.name AS weekName, lifts.current_training_max,
			   week.set_1_percentage, week.set_1_reps, week.set_2_percentage, week.set_2_reps,
			   week.set_3_percentage, week.set_3_reps, week.set_4_percentage, week.set_4_reps,
			   template.sets, template.reps, template.weight_calculation, template.fixed_percentage
			 FROM workout_sessions s
			 INNER JOIN lifts ON lifts.id = s.lift_id
			 INNER JOIN cycles ON cycles.id = s.cycle_id
			 LEFT JOIN supplemental_templates template ON template.id = cycles.supplemental_template_id
			 INNER JOIN week_templates week ON week.id = s.week_template_id
			 WHERE s.id = ?`
		)
		.get(sessionId) as SessionRow | undefined;
	if (!session) return err('Fant ikke økta');
	if (session.status !== 'completed' || !session.completed_date)
		return err('Økta er ikke fullført');

	const top = db
		.prepare('SELECT * FROM main_work WHERE session_id = ? ORDER BY set_number DESC LIMIT 1')
		.get(sessionId) as MainWorkRow | undefined;

	const trainingMax = top?.training_max ?? session.current_training_max;
	const planned = plannedMainSets(session, trainingMax);
	const beforeTop = planned.slice(0, top ? top.set_number - 1 : planned.length);
	const mainSets = [
		...beforeTop,
		...(top && top.actual_reps && top.actual_reps > 0 && top.actual_weight !== null
			? [{ reps: top.actual_reps, weight: top.actual_weight }]
			: [])
	].map(({ reps, weight }) => ({ reps, weight }));

	const supplementalLoad =
		session.weight_calculation === null
			? undefined
			: supplementalWeight(
					{
						weightCalculation: session.weight_calculation,
						fixedPercentage: session.fixed_percentage
					},
					{
						trainingMax,
						set1Percentage: session.set_1_percentage,
						set2Percentage: session.set_2_percentage
					}
				);
	const supplemental =
		top?.supplemental_done && session.sets && session.reps && supplementalLoad !== undefined
			? { sets: session.sets, reps: session.reps, weight: supplementalLoad }
			: undefined;

	const assistanceRows = db
		.prepare(
			`SELECT w.id, e.name, w.sets, w.reps, w.weight FROM assistance_work w
			 INNER JOIN assistance_exercises e ON e.id = w.exercise_id
			 WHERE w.session_id = ? ORDER BY w.id`
		)
		.all(sessionId) as AssistanceRow[];
	const setsOf = db.prepare(
		'SELECT reps FROM assistance_sets WHERE assistance_work_id = ? ORDER BY set_number'
	);
	const assistance = assistanceRows.flatMap((row) => {
		const logged = (setsOf.all(row.id) as { reps: number }[]).map(({ reps }) => reps);
		if (logged.length > 0)
			return [{ name: row.name, weight: row.weight, repsPerSet: logged, approximated: false }];
		if (!row.sets || !row.reps) return [];
		return [
			{
				name: row.name,
				weight: row.weight,
				repsPerSet: evenSplit({ sets: row.sets, reps: row.reps }),
				approximated: true
			}
		];
	});

	const startTime = session.started_at
		? new Date(session.started_at)
		: fallbackStartTime(
				session.completed_date,
				earlierSessionsWithoutStart(db, sessionId, session.completed_date)
			);

	return ok({
		sessionId,
		liftName: session.liftName,
		weekName: session.weekName,
		startTime,
		// The server runs in Europe/Oslo, where the user trains
		utcOffsetSeconds: -startTime.getTimezoneOffset() * 60,
		durationSeconds: session.duration_seconds,
		mainSets,
		supplemental,
		notes: session.notes,
		assistance
	});
};

export const loadActivity = (db: DatabaseSync, sessionId: number): Result<Activity, string> => {
	const input = loadActivityInput(db, sessionId);
	return input.ok ? buildActivity(input.value) : input;
};

// Sessions completed the same day that also get a fallback start, in the order they were logged
const earlierSessionsWithoutStart = (db: DatabaseSync, sessionId: number, day: string): number =>
	(
		db
			.prepare(
				`SELECT COUNT(*) AS n FROM workout_sessions
				 WHERE status = 'completed' AND completed_date = ? AND started_at IS NULL AND id < ?`
			)
			.get(day, sessionId) as { n: number }
	).n;

// Sessions in the order given, which is the order they follow each other in the activity
export const loadCombinedActivity = (
	db: DatabaseSync,
	sessionIds: number[]
): Result<Activity, string> => {
	const parts: Activity[] = [];
	for (const id of sessionIds) {
		const part = loadActivity(db, id);
		if (!part.ok) return part;
		parts.push(part.value);
	}
	return parts.length === 0 ? err('Ingen økter å sende') : ok(combineActivities(parts));
};
