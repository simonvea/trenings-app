import { env } from '$env/dynamic/private';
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

export const stravaViewOf = (sessionId: number): SyncView =>
	syncView({
		enabled: strava !== undefined,
		connected: store.getConnection() !== undefined,
		upload: store.getUpload(sessionId),
		nowMs: Date.now()
	});
