import { restoreTimer } from './sessionTimer';

// A partner timer that has not moved for longer than this was left behind rather than alternated with
export const PARALLEL_WINDOW_MS = 30 * 60 * 1000;

const SESSION_DRAFT = /^session-(\d+)$/;

// The other session this one was done alongside, found from the timers saved on the phone: it is
// the only place a session in progress exists. `drafts` are the stored drafts, key and parsed value.
export const runningPartner = (
	drafts: [key: string, value: unknown][],
	selfId: number,
	nowMs: number,
	today: string
): number | undefined => {
	const candidates = drafts.flatMap(([key, value]) => {
		const id = Number(SESSION_DRAFT.exec(key)?.[1]);
		if (!id || id === selfId) return [];
		const timer = restoreTimer((value as { timer?: unknown } | null | undefined)?.timer, today);
		if (timer.kind !== 'running') return [];
		const lastActive = timer.lastSetAt ?? timer.startedAt;
		return nowMs - lastActive <= PARALLEL_WINDOW_MS ? [{ id, lastActive }] : [];
	});
	return candidates.sort((a, b) => b.lastActive - a.lastActive)[0]?.id;
};

type Partner = { status: string; completedDate: string | null };

// The phone's claim, checked: an unknown id or one that finished on another day would otherwise
// tie this session to a workout it was not part of
export const acceptedPartner = (
	sent: number | null,
	selfId: number,
	partner: Partner | undefined,
	completedDate: string
): number | null => {
	if (sent === null || sent === selfId || !partner) return null;
	const finishedElsewhere =
		partner.status === 'completed' && partner.completedDate !== completedDate;
	return finishedElsewhere ? null : sent;
};
