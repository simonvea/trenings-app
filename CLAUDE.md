# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Development Commands

- `npx vitest run --project server` - Run only server-side (node) tests, e.g. `src/lib/planning/*.spec.ts`
- `npx vitest run --project client --browser.headless` - Browser tests without a display
  (the default launches a visible Chromium and fails without `$DISPLAY`)

Requires Node 24 (`.nvmrc`); `node:sqlite` `createTagStore` is missing in Node 22.
`DB_URL` in `.env` points at the SQLite file; it is created and migrated on startup.

## Architecture

This is a **5/3/1 strength training tracker**.

### Database Architecture

The app uses SQLite with a comprehensive schema for tracking 5/3/1 powerlifting programs:

**Core Entities:**

- `lifts` - Main lifts with training maxes: Squat, Bench, Deadlift, OHP, plus Barbell Row as an alternative (a block picks 4)
- `training_blocks` - Training phases with scheduled workout days
- `cycles` - Training cycles: leader/anchor are 3 weeks, a 7th week is 1 week
- `workout_sessions` - Individual workout sessions linked to cycles and lifts. `duration_seconds` is
  timed on the phone from session start to the last logged set; rest between sets is not stored
- `week_templates` - Percentage/rep schemes for different week types (5+, 3+, 5/3/1+, Deload)

**Supporting Tables:**

- `supplemental_templates` - FSL, BBB, SSL supplemental work patterns
- `assistance_exercises` - Pull/push/legs accessory movements
- `main_work`, `supplemental_work`, `assistance_work` - Actual workout data. `main_work.training_max`
  is the TM the session was done at; completed sessions show weights from it, not the current TM
- `training_max_history` - Historical training max progression
- `training_max_tests` - Heavy test sets logged on the phone, with the TM calculated from them
- `program_templates` (+ `_cycles`, `_assistance`) - Reusable block defaults (e.g. Triumvirate), copied into a block on creation
- `block_assistance` - Planned assistance exercises per lift for a block
- `assistance_sets` - Reps of each set of an `assistance_work` row, in `set_number` order. Rows
  logged before migration 011 have none, so readers fall back to `assistance_work.sets`/`.reps`.
  Main and supplemental sets are not stored: the plan counts as done, and only the top set's
  `main_work.actual_reps` varies
- `strava_connection` (the one connected Strava account and its tokens, stored as issued) and
  `strava_uploads` (one row per session sent: `pending` / `uploading` / `processing` / `done` /
  `failed`). The row is claimed before uploading, which is what keeps a retry from uploading twice.
  `workout_sessions.started_at` is the UTC start from the phone's timer; null before migration 012.
  `workout_sessions.parallel_session_id` is the other session done alongside this one (alternating
  sets), recorded by the phone on completion; no foreign key, followed in both directions
- `day_plan_entries` - How each weekday should run (walks, work, commute, training), one weekly
  template keyed by weekday, not by date

### Key Files

- `src/lib/server/db.ts` - SQLite connection using Node.js DatabaseSync, runs migrations on startup, `transaction()` helper
- `src/lib/server/migrations/NNN_*.sql` - Schema migrations, tracked with `PRAGMA user_version`. Add a new numbered file for schema changes; never edit an applied one
- `src/lib/server/sessionByDate.ts` - The session for a date, and the sessions before and after one.
  Dates are not unique: a new block may reuse the dates of one completed early. `completeBlock` marks
  the sessions left as `skipped`; the running block wins if a date still has two. Link to a session
  by id wherever it is known, and use the date only for "what is on this day"
- `src/lib/planning/` - Block planning: `schedule.ts` (pure session date planning), `blockForm.ts` (form parsing/validation), `db.server.ts` (planning queries)
- `src/lib/assistanceSets.ts` - Pure: parse typed set reps (whole numbers only), totals, and the
  "Sist 7 · 6 · 5" last-time text
- `src/lib/assistanceExercises.ts` - Pure: groups the exercise selects by category with Norwegian
  titles, names sorted. A new `assistance_exercises.category` needs a title here, or it shows under "Annet"
- `src/lib/strava/` - Strava sync. Pure: `payload.ts` (activity file from a performed session),
  `exerciseTypes.ts` (seeded exercise name to Strava `exercise_type`; a test fails when a seeded
  name has none), `token.ts`, `upload.ts`, `syncView.ts` (what the session page shows). Shell, all
  taking an injected `fetch` or database: `client.server.ts`, `db.server.ts`, `activityInput.server.ts`
  (rebuilds a completed session from the plan, `main_work` and `assistance_sets`), `sync.server.ts`,
  `app.server.ts` (wiring; `strava` is undefined when the env is unset). `scripts/strava-backfill.ts`
  sends old sessions by hand, see Strava below
- `src/lib/trainingMax.ts` - Pure TM rules: 1RM estimate, TM from a test, which TM to suggest
  for a new block, when to suggest lowering it after a session (a missed AMRAP: 10 % off; a set at the full
  training max below its planned reps: 85 % of the estimated 1RM), and when to raise it after a
  cycle (`trainingMaxIncrease`; Wendler's +5 kg lower body, +2.5 kg upper body, hardcoded in
  `trainingMaxIncrement`)
- `src/lib/types.ts` - TypeScript definitions for database entities
- `src/routes/admin/` - Desktop admin: training maxes, blocks, new block from a program template,
  edit a block's planned assistance (`blocks/[id]/edit`), and a per-lift button that raises a
  training max by Wendler's increment
- `src/routes/tm-tests/` - Phone page for logging TM tests
- `src/lib/dayPlan/` - Day plan: `time.ts` (clock times, a weekday's next date), `status.ts`
  (pure "now / next" for a time of day, which entry a session belongs to), `form.ts` (edit form
  parsing/validation), `db.server.ts`. Pages in `src/routes/day/` use the `weekday` param
  matcher (`src/params/weekday.ts`): `/day` is today, `/day/[weekday]` that weekday's next
  date, `/day/[weekday]/edit` edits the weekday
- `src/routes/sessions/[date=isoDate]/` - Redirects to the session on that date, or shows a rest day
- `src/routes/sessions/[id=id]/` - Phone session logging; `training-max-check.svelte` is the
  post-session TM card: "lower TM" after missed reps, and "raise TM" (or a hold note) on a lift's
  latest completed week-3 session of a leader/anchor cycle

Dates are local calendar days (`src/lib/date.ts`). The server runs with `TZ=Europe/Oslo`, which
Node follows; SQLite's `date('now', 'localtime')` may not in the Alpine image (no tzdata), so
compute date bounds in JS and pass them in. Dates that matter to the user (session completion,
test date, today's day plan) are still decided on the phone, so a PWA left open overnight stays
right.

### Planning workflow

1. `/admin` - set training maxes (writes `training_max_history`), or raise one by Wendler's
   increment after a cycle (the session card offers the same, but holds it after missed reps),
   list and complete blocks. The 7th week test does not gate the raise; it only checks the TM
2. `/admin/blocks/new` - pick a program template; its cycles and assistance prefill the form.
   Per lift, choose current TM or the latest test (`defaultTrainingMaxSource` picks the default).
   A block may not overlap a running one
3. On submit: `parseBlockForm` validates, `planBlock` computes cycles and session dates,
   `createBlock` inserts block, cycles, `block_assistance` and `workout_sessions` and writes the
   chosen training maxes in one transaction
4. `/sessions/[id]` - shows main work, supplemental (hidden when the template has 0 sets) and
   the block's planned assistance for that lift

### Deployment

- `.github/workflows/deploy.yml`: on push to `main`, runs lint/check/test, pushes
  `registry.opheimutvikling.no/trenings-app:{sha,latest}`, then SSHes to the VPS and runs
  `docker compose pull && up -d` in `/opt/infra/trenings-app` (compose file lives in the infra repo)
- Secrets: `REGISTRY_USERNAME`, `REGISTRY_PASSWORD`, `VPS_SSH_KEY`, `VPS_HOST`, `VPS_USER`
- Served at https://trening.opheimutvikling.no; nginx rate-limits `/login`
- SQLite file on the VPS host: `/opt/infra/trenings-app/data/trening.db` (bind mount to `/app/data`)
- `DB_URL` is read at runtime (`$env/dynamic/private`)

### Strava

- Completed sessions are uploaded as a JSON activity (`data_type=json`; Strava lists only fit/tcx/gpx
  in its docs, but the endpoint accepts JSON). Only work actually done is sent: no warmups and no
  training max. The title is `Styrke: <lift> · <week type>` (e.g. `Styrke: Knebøy · 5/3/1+`); the description is the
  session's comment, then notes on exercises left out or estimated. Sets before the top set and the supplemental count as done as planned.
- Env `STRAVA_CLIENT_ID`, `STRAVA_CLIENT_SECRET` and `STRAVA_REDIRECT_URI`
  (`https://trening.opheimutvikling.no/admin/strava/callback`; it cannot be derived because the
  compose `ORIGIN` is `http://localhost:3000`). Unset: sync is off. The Strava app's callback domain
  must be `trening.opheimutvikling.no`. Connect on `/admin/strava`
- Upload privacy follows the Strava account default: `/uploads` ignores a `visibility` parameter
- `npm run build` also bundles `scripts/strava-backfill.ts` into `build/strava-backfill.mjs`, so it ships
  in the image. On the server: `docker compose exec trenings-app node build/strava-backfill.mjs`, with
  `--send` to upload. `npm run strava:backfill` runs the same bundle locally against `DB_URL`. It lists completed sessions never sent and prints their payloads;
  `-- --send` uploads them (`--since YYYY-MM-DD`, `--session <id>`). Sessions without a stored start
  time and the same day become one activity (`Styrke: Knebøy + Roing · 5/3/1+`, the second part
  starting where the first ended); a session with a recorded start time is never combined. In the app
  each session is its own activity; those without a start time get noon on their day, an hour later for each further such session that day (Strava rejects two uploads with the same start time as duplicates)
- Two workouts done side by side go up as one activity, back to back. On submit the phone looks in
  localStorage for another session's running timer (`parallelSession.ts`: today, a set or the start
  within 30 minutes) and sends it as `parallel_session_id`; the server checks it. The first session
  to finish stays `pending` (shown as "Venter på …") and the second sends both, because Strava cannot
  merge or delete activities afterwards (`parallel.ts`, `uploadPlan`). "Send nå" sends a held session
  by itself; after 6 hours the page shows it as not started instead. Both limits are guesses. If the
  phone could not tell (cleared storage, a timer reset), or the two finish on different days, they go
  up as separate activities and the held one waits for its button
- **Never call the real Strava API from tests, scripts you run while developing, or review.** Use an
  injected fake `fetch`; for a running app, preload a fake that answers strava.com requests locally
  (and do not leave real `STRAVA_*` values in a development `.env`)

### Auth

- Single user. `src/hooks.server.ts` redirects to `/login` unless the `session` cookie verifies
- `src/lib/auth/session.ts`: stateless token `<expiresAtMs>.<hmac>`, 1 year TTL, no DB
- Env `AUTH_PASSWORD` and `AUTH_SECRET` (required at startup). Rotate `AUTH_SECRET` to log out all devices
- Public paths: `/login`, `/health` (docker healthcheck). The Strava callback is not public: it needs the session cookie like every other page

# SvelteKit

You are able to use the Svelte MCP server, where you have access to comprehensive Svelte 5 and SvelteKit documentation. Here's how to use the available tools effectively:

## Available MCP Tools

### 1. list-sections

Use this FIRST to discover all available documentation sections. Returns a structured list with titles, use_cases, and paths.
When asked about Svelte or SvelteKit topics, ALWAYS use this tool at the start of the chat to find relevant sections.

### 2. get-documentation

Retrieves full documentation content for specific sections. Accepts single or multiple sections.
After calling the list-sections tool, you MUST analyze the returned documentation sections (especially the use_cases field) and then use the get-documentation tool to fetch ALL documentation sections that are relevant for the user's task.

### 3. svelte-autofixer

Analyzes Svelte code and returns issues and suggestions.
You MUST use this tool whenever writing Svelte code before sending it to the user. Keep calling it until no issues or suggestions are returned.

### 4. playground-link

Generates a Svelte Playground link with the provided code.
After completing the code, ask the user if they want a playground link. Only call this tool after user confirmation and NEVER if code was written to files in their project.
