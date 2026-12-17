import { formatKg, parseWholeNumber } from './format';

export type AssistanceTotals = { sets: number; reps: number };

export type LastTime = AssistanceTotals & {
	weight: number;
	// Empty for sessions logged before the reps of each set were stored
	repsPerSet: number[];
};

// A set left empty was not done, so it is dropped rather than stored as 0 reps
export const parseSetReps = (typed: string[]): number[] =>
	typed.map(parseWholeNumber).filter((reps): reps is number => reps !== null && reps > 0);

export const totalsOf = (repsPerSet: number[]): AssistanceTotals => ({
	sets: repsPerSet.length,
	reps: repsPerSet.reduce((total, reps) => total + reps, 0)
});

export const formatLastTime = ({ sets, reps, weight, repsPerSet }: LastTime): string => {
	const done = repsPerSet.length > 0 ? repsPerSet.join(' · ') : `${sets} sett, ${reps} reps`;
	return `Sist ${done}${weight ? ` @ ${formatKg(weight)}` : ''}`;
};
