import { localNoon, toIsoDate } from './date';

// The phone's timer start, kept only when it can belong to this session: a timer left running
// from another day, or a wrong phone clock, would put the workout at the wrong time on Strava.
// Returns the UTC instant as ISO 8601, or null.
export const parseStartedAt = (sent: string, completedDate: string, now: Date): string | null => {
	const time = new Date(sent);
	if (sent === '' || Number.isNaN(time.getTime())) return null;
	if (time.getTime() > now.getTime()) return null;
	if (toIsoDate(time) !== completedDate) return null;
	return time.toISOString();
};

const LAST_FALLBACK_HOUR = 23;

// Noon, then an hour later for each further session that day. Strava rejects an upload that
// starts at the same time as an activity it already has, which two sessions on one day would
// otherwise do.
export const fallbackStartTime = (completedDate: string, nthThatDay: number): Date => {
	const start = localNoon(completedDate);
	start.setHours(Math.min(12 + nthThatDay, LAST_FALLBACK_HOUR));
	return start;
};
