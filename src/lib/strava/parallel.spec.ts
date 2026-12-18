import { describe, expect, it } from 'vitest';
import { uploadPlan, type Linked } from './parallel';

const linked = (overrides: Partial<Linked> & Pick<Linked, 'id'>): Linked => ({
	completed: true,
	completedDate: '2026-12-01',
	startedAt: null,
	upload: 'pending',
	...overrides
});

describe('uploadPlan', () => {
	describe('given a session that was done alone', () => {
		it.each(['completion', 'retry-by-user'] as const)(
			'when sending on %s, then it goes up by itself',
			(intent) => {
				// Arrange
				const self = linked({ id: 1 });

				// Act
				const plan = uploadPlan(self, undefined, intent);

				// Assert
				expect(plan).toEqual({ kind: 'send', ids: [1] });
			}
		);
	});

	describe('given a session done alongside another that is not completed yet', () => {
		const self = linked({ id: 1 });
		const partner = linked({ id: 2, completed: false, completedDate: null, upload: undefined });

		it('when it was just completed, then it waits for the partner', () => {
			// Arrange
			const intent = 'completion';

			// Act
			const plan = uploadPlan(self, partner, intent);

			// Assert
			expect(plan).toEqual({ kind: 'wait' });
		});

		it('when the person asks to send it, then it goes up by itself', () => {
			// Arrange
			const intent = 'retry-by-user';

			// Act
			const plan = uploadPlan(self, partner, intent);

			// Assert
			expect(plan).toEqual({ kind: 'send', ids: [1] });
		});
	});

	describe('given a session done alongside another that is completed too', () => {
		it.each(['pending', 'failed'] as const)(
			'when the partner upload is %s, then both go up as one, the earlier start first',
			(upload) => {
				// Arrange
				const self = linked({ id: 2, startedAt: '2026-12-01T10:05:00.000Z' });
				const partner = linked({ id: 1, startedAt: '2026-12-01T10:00:00.000Z', upload });

				// Act
				const plan = uploadPlan(self, partner, 'completion');

				// Assert
				expect(plan).toEqual({ kind: 'send', ids: [1, 2] });
			}
		);

		it('when neither has a start time, then the lower id comes first', () => {
			// Arrange
			const self = linked({ id: 5 });
			const partner = linked({ id: 3 });

			// Act
			const plan = uploadPlan(self, partner, 'completion');

			// Assert
			expect(plan).toEqual({ kind: 'send', ids: [3, 5] });
		});

		it('when only the partner has a start time, then the partner comes first', () => {
			// Arrange
			const self = linked({ id: 3 });
			const partner = linked({ id: 5, startedAt: '2026-12-01T10:00:00.000Z' });

			// Act
			const plan = uploadPlan(self, partner, 'completion');

			// Assert
			expect(plan).toEqual({ kind: 'send', ids: [5, 3] });
		});

		it.each(['uploading', 'processing', 'done', undefined] as const)(
			'when the partner upload is %s, then it goes up by itself',
			(upload) => {
				// Arrange
				const self = linked({ id: 1 });
				const partner = linked({ id: 2, upload });

				// Act
				const plan = uploadPlan(self, partner, 'completion');

				// Assert
				expect(plan).toEqual({ kind: 'send', ids: [1] });
			}
		);

		it('when the partner was completed on another day, then it goes up by itself', () => {
			// Arrange
			const self = linked({ id: 1 });
			const partner = linked({ id: 2, completedDate: '2026-11-30' });

			// Act
			const plan = uploadPlan(self, partner, 'completion');

			// Assert
			expect(plan).toEqual({ kind: 'send', ids: [1] });
		});

		it('when the session itself was never queued and the partner is held, then the held partner is sent by itself', () => {
			// Arrange
			const self = linked({ id: 1, upload: undefined });
			const partner = linked({ id: 2, upload: 'pending' });

			// Act
			const plan = uploadPlan(self, partner, 'completion');

			// Assert
			expect(plan).toEqual({ kind: 'send', ids: [2] });
		});

		it('when the session itself was never queued and the partner is not held, then it goes up by itself', () => {
			// Arrange
			const self = linked({ id: 1, upload: undefined });
			const partner = linked({ id: 2, upload: 'done' });

			// Act
			const plan = uploadPlan(self, partner, 'completion');

			// Assert
			expect(plan).toEqual({ kind: 'send', ids: [1] });
		});

		it('when the person retries a pair that was left unconfirmed, then both go up as one again', () => {
			// Arrange
			const self = linked({ id: 1, upload: 'uploading' });
			const partner = linked({ id: 2, upload: 'uploading' });

			// Act
			const plan = uploadPlan(self, partner, 'retry-by-user');

			// Assert
			expect(plan).toEqual({ kind: 'send', ids: [1, 2] });
		});

		it('when the app sends on completion and the partner is mid-upload, then it goes up by itself', () => {
			// Arrange
			const self = linked({ id: 1 });
			const partner = linked({ id: 2, upload: 'uploading' });

			// Act
			const plan = uploadPlan(self, partner, 'completion');

			// Assert
			expect(plan).toEqual({ kind: 'send', ids: [1] });
		});
	});
});
