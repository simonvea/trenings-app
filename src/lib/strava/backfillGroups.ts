export type UnsentSession = { id: number; completedDate: string; startedAt: string | null };

// Sessions logged without a start time on one day were most likely done in one visit to the gym,
// so they become one activity. A session with a real start time stays on its own: it may be hours
// away from the others.
export const groupForBackfill = (sessions: UnsentSession[]): number[][] => {
	const byDay = new Map<string, number[]>();
	const groups: { day: string; ids: number[] }[] = [];

	for (const { id, completedDate, startedAt } of [...sessions].sort((a, b) => a.id - b.id)) {
		const open = startedAt === null ? byDay.get(completedDate) : undefined;
		if (open) {
			open.push(id);
			continue;
		}
		const ids = [id];
		groups.push({ day: completedDate, ids });
		if (startedAt === null) byDay.set(completedDate, ids);
	}

	return groups.sort((a, b) => a.day.localeCompare(b.day) || a.ids[0] - b.ids[0]).map((g) => g.ids);
};
