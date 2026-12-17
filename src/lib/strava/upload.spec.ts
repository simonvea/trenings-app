import { describe, expect, it } from 'vitest';
import { parseUpload } from './upload';

// Shapes as Strava answered in a spike with a JSON upload
const processing = {
	id: 18291,
	id_str: '18291',
	external_id: 'trenings-app-session-7',
	error: null,
	status: 'Your activity is still being processed.',
	activity_id: null
};

describe('parseUpload', () => {
	it('when the upload is still being processed, then it is processing with its id', () => {
		// Arrange
		const body = processing;

		// Act
		const upload = parseUpload(body);

		// Assert
		expect(upload).toEqual({ ok: true, value: { kind: 'processing', uploadId: 18291 } });
	});

	it('when the answer has an activity id, then it is ready', () => {
		// Arrange
		const body = { ...processing, status: 'Your activity is ready.', activity_id: 21381011859 };

		// Act
		const upload = parseUpload(body);

		// Assert
		expect(upload).toEqual({
			ok: true,
			value: { kind: 'ready', uploadId: 18291, activityId: 21381011859 }
		});
	});

	it('when Strava reports an error, then the upload failed with its message', () => {
		// Arrange
		const body = {
			...processing,
			error: 'fit_1.json duplicate of activity 21381011859',
			status: 'There was an error processing your activity.'
		};

		// Act
		const upload = parseUpload(body);

		// Assert
		expect(upload).toEqual({
			ok: true,
			value: {
				kind: 'failed',
				uploadId: 18291,
				message: 'fit_1.json duplicate of activity 21381011859'
			}
		});
	});

	it('when Strava reports a duplicate, then the message names the other activity without markup', () => {
		// Arrange
		const body = {
			...processing,
			error:
				"trenings-app-session-24 duplicate of <a href='/activities/21381508899' target='_blank'>Styrke: Markl&oslash;ft &middot; 5/3/1+</a>"
		};

		// Act
		const upload = parseUpload(body);

		// Assert
		expect(upload).toEqual({
			ok: true,
			value: {
				kind: 'failed',
				uploadId: 18291,
				message: 'Duplikat av https://www.strava.com/activities/21381508899'
			}
		});
	});

	it.each([[null], [{}], [{ id: 'x' }]])(
		'when the body is %j, then it is not understood',
		(body) => {
			// Arrange
			const answer = body;

			// Act
			const upload = parseUpload(answer);

			// Assert
			expect(upload.ok).toBe(false);
		}
	);
});
