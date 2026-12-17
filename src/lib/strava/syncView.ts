export type UploadStatus = 'pending' | 'uploading' | 'processing' | 'done' | 'failed';

export type UploadRow = {
	status: UploadStatus;
	activityId: number | null;
	error: string | null;
	// Epoch milliseconds
	updatedAt: number;
};

export type SyncView =
	| { kind: 'hidden' }
	| { kind: 'sending' }
	| { kind: 'done'; url: string }
	| { kind: 'unconfirmed' }
	| { kind: 'failed'; reason: string }
	| { kind: 'reconnect' };

// Stored as the error of a failed upload when Strava refused our tokens
export const AUTH_ERROR = 'auth';

// Longer than the request timeout, so an 'uploading' row older than this was cut off mid-request
export const STALE_UPLOAD_MS = 2 * 60 * 1000;

export const syncView = ({
	enabled,
	connected,
	upload,
	nowMs
}: {
	enabled: boolean;
	connected: boolean;
	upload: UploadRow | undefined;
	nowMs: number;
}): SyncView => {
	if (!enabled || !upload) return { kind: 'hidden' };
	switch (upload.status) {
		case 'pending':
		case 'processing':
			return { kind: 'sending' };
		case 'uploading':
			return nowMs - upload.updatedAt > STALE_UPLOAD_MS
				? { kind: 'unconfirmed' }
				: { kind: 'sending' };
		case 'done':
			return { kind: 'done', url: `https://www.strava.com/activities/${upload.activityId}` };
		case 'failed':
			return !connected || upload.error === AUTH_ERROR
				? { kind: 'reconnect' }
				: { kind: 'failed', reason: upload.error ?? 'Ukjent feil' };
	}
};
