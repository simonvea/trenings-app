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
	| { kind: 'waiting'; partner: string }
	| { kind: 'stalled' }
	| { kind: 'done'; url: string }
	| { kind: 'unconfirmed' }
	| { kind: 'failed'; reason: string }
	| { kind: 'reconnect' };

// Stored as the error of a failed upload when Strava refused our tokens
export const AUTH_ERROR = 'auth';

// Longer than the request timeout, so an 'uploading' row older than this was cut off mid-request
export const STALE_UPLOAD_MS = 2 * 60 * 1000;

// How long a finished session waits for the one done alongside it before it is offered as unsent.
// A guess at an upper bound for a workout; the button sends it earlier.
export const HOLD_MS = 6 * 60 * 60 * 1000;

export const syncView = ({
	enabled,
	connected,
	upload,
	partner,
	nowMs
}: {
	enabled: boolean;
	connected: boolean;
	upload: UploadRow | undefined;
	// The session done alongside this one, by the name shown to the person
	partner?: { label: string; completed: boolean };
	nowMs: number;
}): SyncView => {
	if (!enabled || !upload) return { kind: 'hidden' };
	switch (upload.status) {
		case 'pending':
			if (partner && !partner.completed && nowMs - upload.updatedAt <= HOLD_MS)
				return { kind: 'waiting', partner: partner.label };
			// Queued with the session; a restart before the upload began leaves it here for good
			return nowMs - upload.updatedAt > STALE_UPLOAD_MS ? { kind: 'stalled' } : { kind: 'sending' };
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
