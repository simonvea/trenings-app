import type { UploadStatus } from './syncView';

export type Linked = {
	id: number;
	completed: boolean;
	completedDate: string | null;
	startedAt: string | null;
	upload: UploadStatus | undefined;
};

// 'completion' is the app sending a session it just saved; 'retry-by-user' is a button press,
// which must always send whatever is held
export type SendIntent = 'completion' | 'retry-by-user';

export type UploadPlan = { kind: 'wait' } | { kind: 'send'; ids: number[] };

// Strava cannot merge or delete what it already has, so two sessions done together only become
// one activity if the first to finish holds back until the other is saved
export const uploadPlan = (
	self: Linked,
	partner: Linked | undefined,
	intent: SendIntent
): UploadPlan => {
	const alone: UploadPlan = { kind: 'send', ids: [self.id] };
	if (!partner) return alone;
	if (!partner.completed) return intent === 'completion' ? { kind: 'wait' } : alone;
	if (partner.completedDate !== self.completedDate) return alone;
	// Without its own row the session would fail the whole group when the group is claimed, but a
	// partner held for it must not be left waiting for a send that never comes
	if (self.upload === undefined)
		return partner.upload === 'pending' ? { kind: 'send', ids: [partner.id] } : alone;
	if (!isJoinable(partner.upload, intent)) return alone;
	return { kind: 'send', ids: [self, partner].sort(byStart).map(({ id }) => id) };
};

// A pair left unconfirmed has both rows 'uploading'; a retry must send them together again
// rather than split what may already be one activity on Strava
const isJoinable = (upload: Linked['upload'], intent: SendIntent): boolean =>
	upload === 'pending' ||
	upload === 'failed' ||
	(intent === 'retry-by-user' && upload === 'uploading');

// A session without a recorded start goes last: its place in the day is unknown
const byStart = (a: Linked, b: Linked): number => {
	if (a.startedAt !== b.startedAt) {
		if (a.startedAt === null) return 1;
		if (b.startedAt === null) return -1;
		return a.startedAt < b.startedAt ? -1 : 1;
	}
	return a.id - b.id;
};
