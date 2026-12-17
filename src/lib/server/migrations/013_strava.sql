-- The one Strava account the app uploads to. Tokens are stored as issued: the app has a single
-- user and the database file is not exposed.
CREATE TABLE strava_connection (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  athlete_id INTEGER NOT NULL,
  access_token TEXT NOT NULL,
  refresh_token TEXT NOT NULL,
  -- Epoch seconds, as Strava reports it
  expires_at INTEGER NOT NULL,
  scope TEXT NOT NULL
);

-- One row per session sent to Strava. Claiming the row before uploading is what keeps a retry
-- from uploading twice: Strava's own duplicate check is not reliable.
CREATE TABLE strava_uploads (
  session_id INTEGER PRIMARY KEY,
  status TEXT NOT NULL CHECK (status IN ('pending', 'uploading', 'processing', 'done', 'failed')),
  strava_upload_id INTEGER,
  activity_id INTEGER,
  error TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  -- Epoch milliseconds, so a stale 'uploading' row can be told from one in flight
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (session_id) REFERENCES workout_sessions(id)
);
