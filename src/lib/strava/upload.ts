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
		return ok({ kind: 'failed', uploadId, message: b.error });
	if (typeof b.activity_id === 'number')
		return ok({ kind: 'ready', uploadId, activityId: b.activity_id });
	return ok({ kind: 'processing', uploadId });
};
