// Strava's `exercise_type` for each lift and assistance exercise, keyed by the seeded name.
// An exercise without an entry is left out of the upload and named in the description.
const exerciseTypes: Record<string, string> = {
	Squat: 'BARBELL_BACK_SQUAT',
	'Bench Press': 'BARBELL_BENCH_PRESS',
	Deadlift: 'BARBELL_DEADLIFT',
	'Overhead Press': 'OVERHEAD_BARBELL_PRESS',
	// Both the alternative main lift and an assistance exercise carry this name
	'Barbell Row': 'BENT_OVER_BARBELL_ROW',

	'Abs/Core Work': 'CORE_GENERIC',
	'Back Extensions': 'BACK_EXTENSION',
	'Bulgarian Split Squat': 'DUMBBELL_BULGARIAN_SPLIT_SQUATS',
	'Cable Crunch': 'CABLE_CRUNCH',
	'Calf Raise': 'CALF_RAISE_GENERIC',
	'Good Morning': 'GOOD_MORNING',
	'Hanging Leg Raise': 'HANGING_LEG_RAISE',
	'Leg Curls': 'LEG_CURL_GENERIC',
	'Leg Press': 'LEG_PRESS',
	Lunges: 'LUNGE_GENERIC',
	'Romanian Deadlift': 'ROMANIAN_DEADLIFTS',
	'Single-Leg RDL': 'SINGLE_LEG_ROMANIAN_DEADLIFTS',
	'Cable Row': 'SEATED_CABLE_ROW',
	'Dumbbell Row': 'DUMBBELL_ROW',
	'Face Pulls': 'FACE_PULL',
	'Hammer Curls': 'DUMBBELL_HAMMER_CURL',
	'Lat Pulldown': 'LAT_PULLDOWN',
	'Pull-ups/Chin-ups': 'PULL_UP_GENERIC',
	'Rear Delt Fly': 'DUMBBELL_REAR_DELT_FLY',
	Dips: 'CHEST_DIP',
	'Assisted Dips': 'ASSISTED_CHEST_DIP',
	'Dumbbell Bench Press': 'DUMBBELL_BENCH_PRESS',
	'Incline Press': 'INCLINE_DUMBBELL_BENCH_PRESS',
	'Push Ups': 'PUSH_UP_GENERIC',
	'Tricep Extensions': 'TRICEPS_EXTENSION_GENERIC',
	'Tricep Pushdowns': 'CABLE_TRICEPS_PUSHDOWN',
	'Cable External Rotation': 'FORTY_FIVE_DEGREE_CABLE_EXTERNAL_ROTATION',
	'Shoulder internal rotation': 'SHOULDER_STABILITY_GENERIC'
};

export const stravaExerciseType = (name: string): string | undefined =>
	Object.hasOwn(exerciseTypes, name) ? exerciseTypes[name] : undefined;

// The weight logged for these is the help given, not the load lifted
export const weightIsAssistance = (name: string): boolean => name === 'Assisted Dips';
