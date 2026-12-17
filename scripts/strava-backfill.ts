// Sends completed sessions that were never sent to Strava. Run by hand:
//   npm run strava:backfill                    lists what would be sent, sends nothing
//   npm run strava:backfill -- --send          uploads them, oldest first
// On the server it runs inside the container, bundled into the image by `npm run build`:
//   docker compose exec trenings-app node build/strava-backfill.mjs [--send]
// Options: --since YYYY-MM-DD, --session <id>
// Sending needs STRAVA_CLIENT_ID, STRAVA_CLIENT_SECRET and STRAVA_REDIRECT_URI and a connection
// made on /admin/strava. It can run next to the app: both use the same SQLite file and the script
// only writes for a moment after each upload.
import { DatabaseSync } from 'node:sqlite';
import { parseArgs } from 'node:util';
import { loadActivity } from '../src/lib/strava/activityInput.server';
import { createStravaClient } from '../src/lib/strava/client.server';
import { stravaConfig } from '../src/lib/strava/config.server';
import { createStravaStore } from '../src/lib/strava/db.server';
import { createSync } from '../src/lib/strava/sync.server';

const DELAY_BETWEEN_UPLOADS_MS = 3000;
const SCHEMA_VERSION_WITH_STRAVA = 13;

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

try {
	process.loadEnvFile();
} catch {
	// No .env: the variables may come from the shell
}

const { values } = parseArgs({
	options: {
		send: { type: 'boolean', default: false },
		since: { type: 'string' },
		session: { type: 'string' }
	}
});

const dbUrl = process.env.DB_URL;
if (!dbUrl) {
	console.error('DB_URL is not set');
	process.exit(1);
}

const db = new DatabaseSync(dbUrl);
db.exec('PRAGMA foreign_keys = ON');
const { user_version } = db.prepare('PRAGMA user_version').get() as { user_version: number };
if (user_version < SCHEMA_VERSION_WITH_STRAVA) {
	console.error('The database has not been migrated yet: start the app once first');
	process.exit(1);
}

const store = createStravaStore(db);
const wanted = values.session === undefined ? undefined : Number(values.session);
const ids = store
	.unsentSessionIds({ since: values.since })
	.filter((id) => wanted === undefined || id === wanted);

console.log(`${ids.length} completed session(s) not sent to Strava`);

if (!values.send) {
	for (const id of ids) {
		const activity = loadActivity(db, id);
		console.log(`\n# session ${id}`);
		console.log(
			activity.ok ? JSON.stringify(activity.value, null, 2) : `Nothing to send: ${activity.error}`
		);
	}
	console.log('\nNothing was sent. Run with --send to upload.');
	process.exit(0);
}

const config = stravaConfig(process.env);
if (!config) {
	console.error('Set STRAVA_CLIENT_ID, STRAVA_CLIENT_SECRET and STRAVA_REDIRECT_URI to send');
	process.exit(1);
}
if (!store.getConnection()) {
	console.error('Not connected to Strava: connect on /admin/strava first');
	process.exit(1);
}

const sync = createSync({
	store,
	client: createStravaClient(config, fetch),
	loadActivity: (id) => loadActivity(db, id),
	now: Date.now,
	sleep,
	log: console.error
});

// Strava allows 100 requests per 15 minutes, and a failure here is most likely one that would
// repeat (revoked access, rate limit), so the first one ends the run
for (const [index, id] of ids.entries()) {
	if (index > 0) await sleep(DELAY_BETWEEN_UPLOADS_MS);
	store.enqueue(id, Date.now());
	await sync.syncSession(id);
	const upload = store.getUpload(id);
	console.log(`session ${id}: ${upload?.status}${upload?.error ? ` (${upload.error})` : ''}`);
	if (upload?.status === 'failed') {
		console.error('Stopping. Retry that session from its page, then run this again.');
		process.exit(1);
	}
}

// Strava may still have been processing the last uploads when the loop moved on
for (const id of ids) await sync.resolveUpload(id);
console.log('Done.');
