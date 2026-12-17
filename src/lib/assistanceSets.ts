import { formatKg } from './format';

export type AssistanceTotals = { sets: number; reps: number };

export type LastTime = AssistanceTotals & {
	weight: number;
	// Empty for sessions logged before the reps of each set were stored
	repsPerSet: number[];
};

export const totalsOf = (repsPerSet: number[]): AssistanceTotals => ({
	sets: repsPerSet.length,
	reps: repsPerSet.reduce((total, reps) => total + reps, 0)
});

export const formatLastTime = ({ sets, reps, weight, repsPerSet }: LastTime): string => {
	const done = repsPerSet.length > 0 ? repsPerSet.join(' · ') : `${sets} sett, ${reps} reps`;
	return `Sist ${done}${weight ? ` @ ${formatKg(weight)}` : ''}`;
};
