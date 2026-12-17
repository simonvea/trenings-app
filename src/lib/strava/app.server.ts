import { env } from '$env/dynamic/private';
import { translateLiftName } from '$lib/helpers';
import { db } from '$lib/server/db';
import { loadCombinedActivity } from './activityInput.server';
import { createStravaClient } from './client.server';
import { stravaConfig } from './config.server';
import { createStravaStore } from './db.server';
import { createSync } from './sync.server';
import { syncView, type SyncView } from './syncView';

const config = stravaConfig(env);

const store = createStravaStore(db);
const client = config && createStravaClient(config, fetch);

// Undefined when the Strava variables are not set: the rest of the app then never touches Strava
export const strava = config &&
	client && {
		config,
		store,
		client,
		sync: createSync({
			store,
			client,
			loadActivity: (sessionIds) => loadCombinedActivity(db, sessionIds),
			now: Date.now,
			sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
			log: (message) => console.error(message)
		})
	};

export const stravaViewOf = (sessionId: number): SyncView => {
	const upload = store.getUpload(sessionId);
	// Only a queued upload can be held, and the lookup is skipped for the rest
	const partner = upload?.status === 'pending' ? store.linkedOf(sessionId)?.partner : undefined;
	const lift = partner && store.liftNameOf(partner.id);
	return syncView({
		enabled: strava !== undefined,
		connected: store.getConnection() !== undefined,
		upload,
		partner:
			partner && lift
				? { label: translateLiftName(lift), completed: partner.completed }
				: undefined,
		nowMs: Date.now()
	});
};
