import { describe, expect, it } from 'vitest';
import { AUTH_ERROR, STALE_UPLOAD_MS, syncView, type UploadRow } from './syncView';

const now = 1_000_000;
const row = (overrides: Partial<UploadRow>): UploadRow => ({
	status: 'pending',
	activityId: null,
	error: null,
	updatedAt: now,
	...overrides
});

describe('syncView', () => {
	describe('given Strava is not set up', () => {
		it('when there is an upload row, then nothing is shown', () => {
			// Arrange
			const input = { enabled: false, connected: false, upload: row({}), nowMs: now };

			// Act
			const view = syncView(input);

			// Assert
			expect(view).toEqual({ kind: 'hidden' });
		});
	});

	describe('given Strava is set up and connected', () => {
		const base = { enabled: true, connected: true, nowMs: now };

		it('when the session was completed before the upload existed, then nothing is shown', () => {
			// Arrange
			const input = { ...base, upload: undefined };

			// Act
			const view = syncView(input);

			// Assert
			expect(view).toEqual({ kind: 'hidden' });
		});

		it('when the upload has waited to start for longer than a request can take, then it has stalled', () => {
			// Arrange
			const input = {
				...base,
				upload: row({ status: 'pending', updatedAt: now - STALE_UPLOAD_MS - 1 })
			};

			// Act
			const view = syncView(input);

			// Assert
			expect(view).toEqual({ kind: 'stalled' });
		});

		it.each(['pending', 'processing'] as const)(
			'when the upload is %s, then it is sending',
			(status) => {
				// Arrange
				const input = { ...base, upload: row({ status }) };

				// Act
				const view = syncView(input);

				// Assert
				expect(view).toEqual({ kind: 'sending' });
			}
		);

		it('when the upload started a moment ago, then it is sending', () => {
			// Arrange
			const input = { ...base, upload: row({ status: 'uploading', updatedAt: now - 1000 }) };

			// Act
			const view = syncView(input);

			// Assert
			expect(view).toEqual({ kind: 'sending' });
		});

		it('when the upload has been running for longer than a request can take, then it is unconfirmed', () => {
			// Arrange
			const input = {
				...base,
				upload: row({ status: 'uploading', updatedAt: now - STALE_UPLOAD_MS - 1 })
			};

			// Act
			const view = syncView(input);

			// Assert
			expect(view).toEqual({ kind: 'unconfirmed' });
		});

		it('when the upload is done, then it links to the activity', () => {
			// Arrange
			const input = { ...base, upload: row({ status: 'done', activityId: 99 }) };

			// Act
			const view = syncView(input);

			// Assert
			expect(view).toEqual({ kind: 'done', url: 'https://www.strava.com/activities/99' });
		});

		it('when the upload failed, then the reason is shown', () => {
			// Arrange
			const input = { ...base, upload: row({ status: 'failed', error: 'Strava svarte 500' }) };

			// Act
			const view = syncView(input);

			// Assert
			expect(view).toEqual({ kind: 'failed', reason: 'Strava svarte 500' });
		});

		it('when the upload failed on authorization, then the connection must be renewed', () => {
			// Arrange
			const input = { ...base, upload: row({ status: 'failed', error: AUTH_ERROR }) };

			// Act
			const view = syncView(input);

			// Assert
			expect(view).toEqual({ kind: 'reconnect' });
		});
	});

	describe('given Strava is set up but disconnected', () => {
		it('when an upload failed, then the connection must be renewed', () => {
			// Arrange
			const input = {
				enabled: true,
				connected: false,
				upload: row({ status: 'failed', error: 'Strava svarte 500' }),
				nowMs: now
			};

			// Act
			const view = syncView(input);

			// Assert
			expect(view).toEqual({ kind: 'reconnect' });
		});
	});
});
