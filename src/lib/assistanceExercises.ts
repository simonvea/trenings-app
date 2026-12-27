import type { AssistanceExerciseDb } from './types';

type Categorised = Pick<AssistanceExerciseDb, 'name'> & { category?: string | null };

export type ExerciseGroup<T> = { title: string; exercises: T[] };

const categories = [
	{ category: 'push', title: 'Press' },
	{ category: 'pull', title: 'Trekk' },
	{ category: 'legs/core', title: 'Bein og kjerne' }
];

const isKnown = (category?: string | null): boolean =>
	categories.some((known) => known.category === category);

const byName = (a: Categorised, b: Categorised): number => a.name.localeCompare(b.name, 'nb');

/** Every exercise lands in exactly one group, so a category missing here still shows its exercises. */
export const groupExercises = <T extends Categorised>(exercises: T[]): ExerciseGroup<T>[] =>
	[
		...categories.map(({ category, title }) => ({
			title,
			exercises: exercises.filter((exercise) => exercise.category === category).toSorted(byName)
		})),
		{
			title: 'Annet',
			exercises: exercises.filter((exercise) => !isKnown(exercise.category)).toSorted(byName)
		}
	].filter((group) => group.exercises.length > 0);
