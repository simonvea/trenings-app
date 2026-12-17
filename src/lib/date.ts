// Dates are passed around as local calendar days (YYYY-MM-DD). `Date.toJSON()` is UTC and
// gives yesterday's date between midnight and 02:00 in Norway, so it must not be used here.

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

const pad = (n: number): string => String(n).padStart(2, '0');

export const toIsoDate = (date: Date): string =>
	`${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

export const parseIsoDate = (iso: string): Date => {
	const match = ISO_DATE.exec(iso);
	if (!match) throw new Error(`Not an ISO date: ${iso}`);
	const [, year, month, day] = match.map(Number);
	return new Date(year, month - 1, day);
};

// Rejects days that only look like dates, e.g. 2026-02-30, which Date would roll into March
export const isIsoDate = (iso: string): boolean =>
	ISO_DATE.test(iso) && toIsoDate(parseIsoDate(iso)) === iso;

// SQLite CURRENT_TIMESTAMP is UTC without a zone marker, e.g. '2026-09-27 22:30:00'
export const localDateOfUtcTimestamp = (timestamp: string): string =>
	toIsoDate(new Date(`${timestamp.replace(' ', 'T')}Z`));

// Sessions logged before the start time was stored get noon, so the activity lands on the right day
export const localNoon = (iso: string): Date => {
	const day = parseIsoDate(iso);
	day.setHours(12);
	return day;
};

export const today = (): string => toIsoDate(new Date());

export const addDays = (iso: string, days: number): string => {
	const date = parseIsoDate(iso);
	date.setDate(date.getDate() + days);
	return toIsoDate(date);
};

const capitalize = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

export const formatDayHeading = (iso: string): string =>
	capitalize(
		parseIsoDate(iso).toLocaleDateString('nb', { weekday: 'long', day: 'numeric', month: 'long' })
	);

export const formatShortDate = (iso: string): string =>
	parseIsoDate(iso).toLocaleDateString('nb', { day: 'numeric', month: 'short' });

export const formatWeekdayShort = (iso: string): string =>
	parseIsoDate(iso).toLocaleDateString('nb', { weekday: 'short' });
