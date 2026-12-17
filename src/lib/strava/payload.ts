import { err, ok, type Result } from '../result';
import { stravaExerciseType, weightIsAssistance } from './exerciseTypes';
import { translateLiftName } from '../helpers';

export type PerformedSet = { reps: number; weight: number };

export type ActivityInput = {
	sessionId: number;
	// The seeded English name, which is also the key of the Strava exercise type
	liftName: string;
	// The week template, e.g. '5/3/1+' or 'Deload'
	weekName: string;
	startTime: Date;
	utcOffsetSeconds: number;
	durationSeconds: number | null;
	mainSets: PerformedSet[];
	supplemental: { sets: number; reps: number; weight: number } | undefined;
	// The comment written when the session was completed
	notes: string | null;
	assistance: {
		name: string;
		weight: number | null;
		repsPerSet: number[];
		// Reps per set split evenly from a total, for sessions logged before per-set reps
		approximated: boolean;
	}[];
};

export type StravaSet = {
	exercise_type: string;
	repetitions: number;
	weight?: number;
	duration: number;
	start_time: string;
};

export type StravaFile = {
	version: '1.0';
	start_time: string;
	utc_offset: number;
	elapsed_time: number;
	sets: StravaSet[];
};

export type Activity = {
	// The sessions it covers, more than one when they were combined
	sessionIds: number[];
	// What the title is made of, kept so activities can be combined
	liftLabel: string;
	weekName: string;
	name: string;
	description: string;
	externalId: string;
	file: StravaFile;
};

// Rest is not timed per set, so a session logged without the timer gets a flat guess per set
const ESTIMATED_SECONDS_PER_SET = 60;
const MAX_SET_DURATION_SECONDS = 45;

export const externalIdOf = (sessionIds: number[]): string =>
	`trenings-app-session-${sessionIds.join('-')}`;

const titleOf = (liftLabels: string[], weekNames: string[]): string =>
	`Styrke: ${liftLabels.join(' + ')} · ${weekNames.join(' + ')}`;

type Planned = { exerciseType: string; reps: number; weight: number | undefined };

export const buildActivity = (input: ActivityInput): Result<Activity, string> => {
	const lift = stravaExerciseType(input.liftName);
	const planned: Planned[] = [];
	const unmapped: string[] = [];
	const approximated: string[] = [];

	if (lift) {
		for (const set of input.mainSets) {
			planned.push({ exerciseType: lift, reps: set.reps, weight: set.weight });
		}
		const { supplemental } = input;
		if (supplemental) {
			for (let i = 0; i < supplemental.sets; i++) {
				planned.push({ exerciseType: lift, reps: supplemental.reps, weight: supplemental.weight });
			}
		}
	} else if (input.mainSets.length > 0) {
		unmapped.push(input.liftName);
	}

	for (const exercise of input.assistance) {
		const exerciseType = stravaExerciseType(exercise.name);
		if (!exerciseType) {
			unmapped.push(exercise.name);
			continue;
		}
		if (exercise.approximated) approximated.push(exercise.name);
		const weight =
			exercise.weight === null || weightIsAssistance(exercise.name) ? undefined : exercise.weight;
		for (const reps of exercise.repsPerSet) planned.push({ exerciseType, reps, weight });
	}

	if (planned.length === 0) return err('Ingen sett å sende');

	const elapsed = input.durationSeconds ?? planned.length * ESTIMATED_SECONDS_PER_SET;
	const spacing = Math.floor(elapsed / planned.length);
	// A session shorter than its number of sets would otherwise give sets of 0 seconds
	const setDuration = Math.max(1, Math.min(MAX_SET_DURATION_SECONDS, spacing));
	const startMs = input.startTime.getTime();

	const sets: StravaSet[] = planned.map(({ exerciseType, reps, weight }, index) => ({
		exercise_type: exerciseType,
		repetitions: reps,
		...(weight === undefined ? {} : { weight }),
		duration: setDuration,
		start_time: new Date(startMs + index * spacing * 1000).toISOString()
	}));

	const liftLabel = translateLiftName(input.liftName);
	return ok({
		sessionIds: [input.sessionId],
		liftLabel,
		weekName: input.weekName,
		name: titleOf([liftLabel], [input.weekName]),
		description: describeGaps(input.notes, unmapped, approximated),
		externalId: externalIdOf([input.sessionId]),
		file: {
			version: '1.0',
			start_time: input.startTime.toISOString(),
			utc_offset: input.utcOffsetSeconds,
			elapsed_time: elapsed,
			sets
		}
	});
};

const describeGaps = (notes: string | null, unmapped: string[], approximated: string[]): string =>
	[
		notes ?? '',
		unmapped.length > 0 ? `Ikke med i loggen: ${unmapped.join(', ')}.` : '',
		approximated.length > 0 ? `Reps per sett er anslått for: ${approximated.join(', ')}.` : ''
	]
		.filter(Boolean)
		.join('\n');

// Two sessions done in one visit to the gym as one activity: the parts follow each other, each
// starting where the one before ended, however long they were logged to start apart.
export const combineActivities = (parts: Activity[]): Activity => {
	if (parts.length === 1) return parts[0];
	const [first] = parts;
	const sessionIds = parts.flatMap((p) => p.sessionIds);
	const groupStartMs = Date.parse(first.file.start_time);

	let offsetSeconds = 0;
	const sets = parts.flatMap(({ file }) => {
		const partStartMs = Date.parse(file.start_time);
		const shifted = file.sets.map((set) => ({
			...set,
			start_time: new Date(
				groupStartMs + offsetSeconds * 1000 + (Date.parse(set.start_time) - partStartMs)
			).toISOString()
		}));
		offsetSeconds += file.elapsed_time;
		return shifted;
	});

	return {
		liftLabel: parts.map((p) => p.liftLabel).join(' + '),
		weekName: [...new Set(parts.map((p) => p.weekName))].join(' + '),
		name: titleOf(
			parts.map((p) => p.liftLabel),
			[...new Set(parts.map((p) => p.weekName))]
		),
		description: parts
			.map((p) => p.description)
			.filter(Boolean)
			.join('\n'),
		sessionIds,
		externalId: externalIdOf(sessionIds),
		file: { ...first.file, elapsed_time: offsetSeconds, sets }
	};
};
