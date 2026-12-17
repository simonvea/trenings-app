export type StravaConfig = { clientId: string; clientSecret: string; redirectUri: string };

// Strava sync is off unless all three are set, so a deploy without them behaves as before
export const stravaConfig = (env: Record<string, string | undefined>): StravaConfig | undefined => {
	const { STRAVA_CLIENT_ID, STRAVA_CLIENT_SECRET, STRAVA_REDIRECT_URI } = env;
	if (!STRAVA_CLIENT_ID || !STRAVA_CLIENT_SECRET || !STRAVA_REDIRECT_URI) return undefined;
	return {
		clientId: STRAVA_CLIENT_ID,
		clientSecret: STRAVA_CLIENT_SECRET,
		redirectUri: STRAVA_REDIRECT_URI
	};
};
