import { normalizeWeight } from './core';
import type { Set, WeekTemplateDb } from './types';

// The 7th week fourth set is NULL in the database and undefined in the plain types
export type WeekSets = Pick<
	WeekTemplateDb,
	| 'set_1_percentage'
	| 'set_1_reps'
	| 'set_2_percentage'
	| 'set_2_reps'
	| 'set_3_percentage'
	| 'set_3_reps'
> & { set_4_percentage?: number | null; set_4_reps?: number | null };

// The work sets of a week at a training max. Shared by the session page and the Strava payload,
// so what is uploaded is what was shown on the phone.
export const plannedMainSets = (week: WeekSets, trainingMax: number): Set[] => [
	{
		reps: week.set_1_reps,
		weight: normalizeWeight(trainingMax * week.set_1_percentage),
		isAmrap: false
	},
	{
		reps: week.set_2_reps,
		weight: normalizeWeight(trainingMax * week.set_2_percentage),
		isAmrap: false
	},
	{
		reps: Math.abs(week.set_3_reps),
		weight: normalizeWeight(trainingMax * week.set_3_percentage),
		isAmrap: week.set_3_reps < 0,
		recordsReps: week.set_3_reps < 0
	},
	...(week.set_4_reps && week.set_4_percentage
		? [
				{
					reps: Math.abs(week.set_4_reps),
					weight: normalizeWeight(trainingMax * week.set_4_percentage),
					isAmrap: week.set_4_reps < 0,
					// A missed rep at the full training max means it is too heavy
					recordsReps: week.set_4_reps < 0 || week.set_4_percentage >= 1
				}
			]
		: [])
];
