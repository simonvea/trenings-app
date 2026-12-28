<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import { formatDayHeading } from '$lib/date';
	import type { SyncView } from '$lib/strava/syncView';
	import { formatDuration, formatKg, formatReps, formatSupplemental } from '$lib/format';
	import type { AssistanceExerciseDb, AssistanceWorkDb, MainLift, MainWorkDb } from '$lib/types';

	type Props = {
		mainLift: MainLift;
		completedDate: string | undefined;
		durationSeconds: number | null;
		notes: string | null;
		sessionId: number;
		strava: SyncView | undefined;
		mainWork: MainWorkDb[];
		assistanceWork: (AssistanceWorkDb & Pick<AssistanceExerciseDb, 'name'>)[];
	};

	const {
		mainLift,
		completedDate,
		durationSeconds,
		notes,
		sessionId,
		strava,
		mainWork,
		assistanceWork
	}: Props = $props();

	const supplementalDone = $derived(mainWork.some((w) => w.supplemental_done));

	// What the status endpoint last said, until the page itself loads a newer state
	let polled = $state<SyncView>();
	$effect(() => {
		void strava;
		polled = undefined;
	});
	const view = $derived(polled ?? strava);

	const POLL_EVERY_MS = 3000;
	const MAX_POLLS = 40;
	// A boolean, so a poll that brings the same state does not restart the effect and its count
	const sending = $derived(view?.kind === 'sending');
	$effect(() => {
		if (!sending) return;
		let polls = 0;
		const timer = setInterval(async () => {
			if (++polls > MAX_POLLS) return clearInterval(timer);
			const response = await fetch(
				resolve('/sessions/[id=id]/strava', { id: String(sessionId) })
			).catch(() => null);
			if (response?.ok) polled = await response.json();
		}, POLL_EVERY_MS);
		return () => clearInterval(timer);
	});
</script>

<section class="card summary">
	<p class="done-banner">
		Fullført{completedDate ? ` ${formatDayHeading(completedDate).toLowerCase()}` : ''}
		{#if durationSeconds !== null}
			<span class="num">· {formatDuration(durationSeconds)}</span>
		{/if}
	</p>

	{#if view && view.kind !== 'hidden'}
		<div class="strava" class:problem={view.kind === 'failed' || view.kind === 'reconnect'}>
			<p role="status">
				{#if view.kind === 'sending'}
					Sender til Strava …
				{:else if view.kind === 'waiting'}
					Venter på {view.partner} – sendes til Strava som én økt når den er fullført.
				{:else if view.kind === 'done'}
					<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- an address on Strava, not a route of this app -->
					Lagt ut på Strava · <a href={view.url} rel="external noreferrer">Åpne</a>
				{:else if view.kind === 'stalled'}
					Sendingen til Strava ble ikke startet.
				{:else if view.kind === 'unconfirmed'}
					Sendt, men ikke bekreftet. Sjekk Strava før du prøver igjen.
				{:else if view.kind === 'reconnect'}
					Strava-tilkoblingen må fornyes · <a href={resolve('/admin/strava')}>Koble til på nytt</a>
				{:else}
					Ikke sendt til Strava: {view.reason}
				{/if}
			</p>
			{#if view.kind === 'waiting'}
				<form method="POST" action="?/syncStrava" use:enhance>
					<input type="hidden" name="session_id" value={sessionId} />
					<button type="submit">Send nå</button>
				</form>
			{:else if view.kind === 'failed' || view.kind === 'stalled' || view.kind === 'unconfirmed' || view.kind === 'reconnect'}
				<form method="POST" action="?/syncStrava" use:enhance>
					<input type="hidden" name="session_id" value={sessionId} />
					<button type="submit">Prøv igjen</button>
				</form>
			{/if}
		</div>
	{/if}

	<h2 class="section-title">Arbeidssett</h2>
	<ul>
		{#each mainWork as work (work.id)}
			<li class="num">
				<span>
					{work.planned_reps}{work.is_amrap ? '+' : ''} × {formatKg(work.planned_weight)}
				</span>
				<strong class:missed={work.actual_reps == null}>
					{work.actual_reps == null ? 'Ikke tatt' : formatReps(work.actual_reps)}
				</strong>
			</li>
		{/each}
	</ul>

	{#if mainLift.supplemental.sets > 0}
		<h2 class="section-title">{mainLift.supplemental.name}</h2>
		<ul>
			<li class="num">
				<span>
					{formatSupplemental(mainLift.supplemental)}
				</span>
				<strong class:missed={!supplementalDone}>
					{supplementalDone ? 'Fullført' : 'Ikke fullført'}
				</strong>
			</li>
		</ul>
	{/if}

	{#if assistanceWork.length > 0}
		<h2 class="section-title">Assistanse</h2>
		<ul>
			{#each assistanceWork as work (work.id)}
				<li class="num">
					<span>{work.name}</span>
					<strong>
						{work.sets} sett · {work.reps} reps{work.weight ? ` @ ${formatKg(work.weight)}` : ''}
					</strong>
				</li>
			{/each}
		</ul>
	{/if}

	{#if notes}
		<h2 class="section-title">Kommentar</h2>
		<p class="notes">{notes}</p>
	{/if}
</section>

<style>
	h2 {
		margin: 1.25rem 0 0.4rem;
	}

	.summary {
		padding: 1rem;
	}

	.done-banner {
		margin: 0 0 0.5rem;
		padding: 0.6rem 0.8rem;
		border-radius: var(--radius-sm);
		background: var(--success-soft);
		color: var(--success);
		font-weight: 700;
	}

	.strava {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
		margin: 0 0 0.5rem;
		padding: 0.5rem 0.8rem;
		border-radius: var(--radius-sm);
		background: var(--surface);
		border: 1px solid var(--border);
	}

	.strava p {
		margin: 0;
	}

	.strava button {
		white-space: nowrap;
	}

	.strava.problem {
		border-color: var(--danger);
	}

	ul {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	li {
		display: flex;
		justify-content: space-between;
		gap: 1rem;
		padding: 0.6rem 0;
		border-bottom: 1px solid var(--border);
	}

	li:last-child {
		border-bottom: 0;
	}

	strong {
		text-align: right;
	}

	.missed {
		color: var(--text-muted);
		font-weight: 600;
	}

	.notes {
		margin: 0;
		white-space: pre-wrap;
	}
</style>
