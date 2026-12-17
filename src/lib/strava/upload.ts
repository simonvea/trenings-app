import { err, ok, type Result } from '../result';

export type UploadState =
	| { kind: 'processing'; uploadId: number }
	| { kind: 'ready'; uploadId: number; activityId: number }
	| { kind: 'failed'; uploadId: number; message: string };

// Strava answers a new upload and every later poll with the same shape
export const parseUpload = (body: unknown): Result<UploadState, string> => {
	const b = body as Record<string, unknown> | null;
	if (typeof b !== 'object' || b === null || typeof b.id !== 'number')
		return err('Uventet svar fra Strava');
	const uploadId = b.id;
	if (typeof b.error === 'string' && b.error !== '')
		return ok({ kind: 'failed', uploadId, message: readableError(b.error) });
	if (typeof b.activity_id === 'number')
		return ok({ kind: 'ready', uploadId, activityId: b.activity_id });
	return ok({ kind: 'processing', uploadId });
};

// Strava words a duplicate as HTML with a link to the other activity, which would show up as
// markup in the page
const readableError = (error: string): string => {
	const duplicateOf = /duplicate of .*\/activities\/(\d+)/.exec(error);
	return duplicateOf ? `Duplikat av https://www.strava.com/activities/${duplicateOf[1]}` : error;
};
