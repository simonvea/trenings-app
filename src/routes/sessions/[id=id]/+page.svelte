<script lang="ts">
	import { onMount } from 'svelte';
	import { formatKg } from '$lib/format';
	import { translateCycleType } from '$lib/helpers';
	import type { PageProps } from './$types';
	import DayNav from '../day-nav.svelte';
	import SessionForm from './session-form.svelte';
	import SessionSummary from './session-summary.svelte';
	import TrainingMaxCheck from './training-max-check.svelte';

	const { data }: PageProps = $props();

	const session = $derived(data.session);
	const mainLift = $derived(data.mainLift);

	onMount(() => {
		let lock: WakeLockSentinel | undefined;
		const keepScreenOn = (): void => {
			navigator.wakeLock
				?.request('screen')
				.then((l) => (lock = l))
				.catch((e: Error) => console.debug('Screen wake lock refused', e.message));
		};
		// The browser drops the lock whenever the app is backgrounded, e.g. to change music
		const onVisible = (): void => {
			if (document.visibilityState === 'visible') keepScreenOn();
		};
		keepScreenOn();
		document.addEventListener('visibilitychange', onVisible);
		return () => {
			document.removeEventListener('visibilitychange', onVisible);
			lock?.release();
		};
	});
</script>

<div class="session-page">
	<DayNav date={session.planned_date} previousId={data.previousId} nextId={data.nextId}>
		{#if session.cycle_type === '7th week'}
			<!-- A 7th week is a single week, so its week number says nothing -->
			7. uke · {session.weekName}
		{:else}
			{translateCycleType(session.cycle_type)}
			{session.cycle_number_in_block} · uke {session.week_number_in_cycle} · {session.weekName}
		{/if}
	</DayNav>

	<header class="lift">
		<h2>{mainLift.name}</h2>
		<span class="muted num">
			TM {formatKg(data.trainingMax)}
			{#if data.trainingMax !== session.current_training_max}
				· nå {formatKg(session.current_training_max)}
			{/if}
		</span>
	</header>

	{#if data.history}
		{#key session.session_id}
			<TrainingMaxCheck
				check={data.tmCheck}
				increase={data.tmIncrease}
				sessionId={session.session_id}
				liftId={session.lift_id}
				trainingMax={session.current_training_max}
				openTest={data.openTest}
			/>
		{/key}
		<SessionSummary
			{mainLift}
			completedDate={session.session_completed_date ?? undefined}
			durationSeconds={session.duration_seconds}
			notes={session.session_notes}
			sessionId={session.session_id}
			strava={data.stravaView}
			mainWork={data.history.mainWork}
			assistanceWork={data.history.assistanceWork}
		/>
	{:else}
		{#if session.status === 'skipped'}
			<p class="card skipped">
				Hoppet over da blokka ble fullført. Du kan fortsatt registrere økta.
			</p>
		{/if}
		{#key session.session_id}
			<SessionForm
				sessionId={session.session_id}
				trainingMax={session.current_training_max}
				oneRepMax={data.oneRepMax}
				{mainLift}
				exercises={data.exercises}
				plannedAssistance={data.plannedAssistance}
			/>
		{/key}
	{/if}
</div>

<style>
	/* Keep reps and check marks within one glance on wide screens */
	.session-page {
		max-width: 640px;
		margin: 0 auto;
	}

	.lift {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 1rem;
		margin: 0.5rem 0.25rem 1rem;
	}

	.lift h2 {
		font-size: 2rem;
		font-weight: 800;
	}

	.skipped {
		margin-bottom: 1rem;
		padding: 0.8rem 1rem;
	}
</style>
