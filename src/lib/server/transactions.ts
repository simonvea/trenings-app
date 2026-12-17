import { totalsOf } from '$lib/assistanceSets';
import { sql } from './db';

export function completeMainWorkout({
	sessionId,
	setNumber,
	plannedReps,
	plannedWeight,
	actualWeight,
	actualReps,
	isAmrap,
	hasDoneSupplemental,
	notes,
	trainingMax,
	completedDate,
	durationSeconds,
	startedAt,
	parallelSessionId
}: {
	sessionId: number;
	setNumber: number;
	plannedWeight: number;
	plannedReps: number;
	actualWeight: number;
	actualReps: number | null;
	isAmrap: boolean;
	hasDoneSupplemental: boolean;
	notes: string;
	trainingMax: number | null;
	completedDate: string;
	durationSeconds: number | null;
	startedAt: string | null;
	parallelSessionId: number | null;
}) {
	const amrap = isAmrap ? 1 : 0;
	const supplementalDone = hasDoneSupplemental ? 1 : 0;
	sql.run`
     INSERT INTO main_work (session_id, set_number, planned_weight, planned_reps, actual_weight, actual_reps, is_amrap, supplemental_done, training_max)
     VALUES (${sessionId},${setNumber},${plannedWeight},${plannedReps},${actualWeight},${actualReps},${amrap},${supplementalDone},${trainingMax})
`;

	sql.run`UPDATE workout_sessions SET status = 'completed', completed_date = ${completedDate}, notes = ${notes || null}, duration_seconds = ${durationSeconds}, started_at = ${startedAt}, parallel_session_id = ${parallelSessionId} WHERE id = ${sessionId}`;
}

export function addAssistanceWork({
	sessionId,
	exerciseId,
	repsPerSet,
	weight
}: {
	sessionId: number;
	exerciseId: number;
	repsPerSet: number[];
	weight: number | null;
}) {
	const { sets, reps } = totalsOf(repsPerSet);
	const { lastInsertRowid } =
		sql.run`INSERT INTO assistance_work (session_id, exercise_id, sets, reps, weight)
            VALUES (${sessionId}, ${exerciseId}, ${sets}, ${reps}, ${weight})`;

	repsPerSet.forEach((setReps, index) => {
		sql.run`INSERT INTO assistance_sets (assistance_work_id, set_number, reps)
            VALUES (${lastInsertRowid}, ${index + 1}, ${setReps})`;
	});
}
