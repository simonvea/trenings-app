import { describe, expect, it } from 'vitest';
import { PARALLEL_WINDOW_MS, acceptedPartner, runningPartner } from './parallelSession';
import { toIsoDate } from './date';

const now = new Date(2026, 11, 1, 18, 0).getTime();
const today = toIsoDate(new Date(now));
const minutesAgo = (minutes: number): number => now - minutes * 60_000;

const running = (startedAt: number, lastSetAt?: number): unknown => ({
	timer: { kind: 'running', startedAt, lastSetAt }
});

describe('runningPartner', () => {
	describe('given session 7 is being submitted', () => {
		it('when session 8 has a timer with a set logged 5 minutes ago, then session 8 is the partner', () => {
			// Arrange
			const drafts: [string, unknown][] = [['session-8', running(minutesAgo(40), minutesAgo(5))]];

			// Act
			const partner = runningPartner(drafts, 7, now, today);

			// Assert
			expect(partner).toBe(8);
		});

		it('when session 8 has a timer started 10 minutes ago and no set yet, then it is the partner', () => {
			// Arrange
			const drafts: [string, unknown][] = [['session-8', running(minutesAgo(10))]];

			// Act
			const partner = runningPartner(drafts, 7, now, today);

			// Assert
			expect(partner).toBe(8);
		});

		it('when the other timer is idle, then there is no partner', () => {
			// Arrange
			const drafts: [string, unknown][] = [['session-8', { timer: { kind: 'idle' } }]];

			// Act
			const partner = runningPartner(drafts, 7, now, today);

			// Assert
			expect(partner).toBeUndefined();
		});

		it('when the other timer started yesterday, then there is no partner', () => {
			// Arrange
			const yesterday = new Date(2026, 10, 30, 20, 0).getTime();
			const drafts: [string, unknown][] = [['session-8', running(yesterday, yesterday)]];

			// Act
			const partner = runningPartner(drafts, 7, now, today);

			// Assert
			expect(partner).toBeUndefined();
		});

		it('when the other timer last moved just past the window, then there is no partner', () => {
			// Arrange
			const stale = now - PARALLEL_WINDOW_MS - 1000;
			const drafts: [string, unknown][] = [['session-8', running(stale - 60_000, stale)]];

			// Act
			const partner = runningPartner(drafts, 7, now, today);

			// Assert
			expect(partner).toBeUndefined();
		});

		it('when the only running timer is its own, then there is no partner', () => {
			// Arrange
			const drafts: [string, unknown][] = [['session-7', running(minutesAgo(30), minutesAgo(1))]];

			// Act
			const partner = runningPartner(drafts, 7, now, today);

			// Assert
			expect(partner).toBeUndefined();
		});

		it('when only an assistance draft key has a running timer, then it is ignored', () => {
			// Arrange
			const drafts: [string, unknown][] = [
				['session-8-assistance-1', running(minutesAgo(30), minutesAgo(1))]
			];

			// Act
			const partner = runningPartner(drafts, 7, now, today);

			// Assert
			expect(partner).toBeUndefined();
		});

		it.each([[undefined], [null], ['text'], [{}], [{ timer: 3 }]])(
			'when a draft holds %j, then it is ignored',
			(value) => {
				// Arrange
				const drafts: [string, unknown][] = [['session-8', value]];

				// Act
				const partner = runningPartner(drafts, 7, now, today);

				// Assert
				expect(partner).toBeUndefined();
			}
		);

		it('when several timers are running, then the most recently active one is the partner', () => {
			// Arrange
			const drafts: [string, unknown][] = [
				['session-8', running(minutesAgo(50), minutesAgo(20))],
				['session-9', running(minutesAgo(50), minutesAgo(2))]
			];

			// Act
			const partner = runningPartner(drafts, 7, now, today);

			// Assert
			expect(partner).toBe(9);
		});
	});
});

describe('acceptedPartner', () => {
	describe('given session 7 completed on 2026-12-01', () => {
		const completedDate = '2026-12-01';

		it('when session 8 exists and is still open, then it is the partner', () => {
			// Arrange
			const partner = { status: 'planned', completedDate: null };

			// Act
			const accepted = acceptedPartner(8, 7, partner, completedDate);

			// Assert
			expect(accepted).toBe(8);
		});

		it('when session 8 was completed the same day, then it is the partner', () => {
			// Arrange
			const partner = { status: 'completed', completedDate };

			// Act
			const accepted = acceptedPartner(8, 7, partner, completedDate);

			// Assert
			expect(accepted).toBe(8);
		});

		it('when session 8 was completed another day, then there is no partner', () => {
			// Arrange
			const partner = { status: 'completed', completedDate: '2026-11-30' };

			// Act
			const accepted = acceptedPartner(8, 7, partner, completedDate);

			// Assert
			expect(accepted).toBeNull();
		});

		it.each([
			['nothing was sent', null, { status: 'planned', completedDate: null }],
			['it is the session itself', 7, { status: 'planned', completedDate: null }],
			['the session does not exist', 8, undefined]
		])('when %s, then there is no partner', (_, sent, partner) => {
			// Arrange
			const claim = sent;

			// Act
			const accepted = acceptedPartner(claim, 7, partner, completedDate);

			// Assert
			expect(accepted).toBeNull();
		});
	});
});
