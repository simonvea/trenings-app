<script lang="ts">
	import { onMount } from 'svelte';
	import { enhance } from '$app/forms';
	import { today } from '$lib/date';
	import { browserStorage, clearDrafts, readDraft, readDrafts, writeDraft } from '$lib/draft';
	import { runningPartner } from '$lib/parallelSession';
	import {
		formatClock,
		formatKg,
		formatReps,
		formatSupplemental,
		parseWholeNumber
	} from '$lib/format';
	import {
		durationSeconds,
		logSet,
		restMs,
		restoreTimer,
		startTimer,
		totalMs,
		type SessionTimer
	} from '$lib/sessionTimer';
	import { suggestedAmrapReps } from '$lib/trainingMax';
	import type { AssistanceExerciseDb, MainLift } from '$lib/types';
	import type { PlannedAssistance } from './+page.server';
	import AssistanceSelect from './assistance-select.svelte';

	type Props = {
		sessionId: number;
		trainingMax: number;
		oneRepMax: number;
		mainLift: MainLift;
		exercises: AssistanceExerciseDb[];
		plannedAssistance: PlannedAssistance[];
	};

	const { sessionId, trainingMax, oneRepMax, mainLift, exercises, plannedAssistance }: Props =
		$props();

	// The page keys this component on the session, so props are read once as starting state.
	const initial = () => ({ mainLift });
	const start = initial();

	const warmupSets = $state(start.mainLift.warmupSets.map((s) => ({ ...s, done: false })));
	const workSets = $state(start.mainLift.sets.map((s) => ({ ...s, done: false })));
	const supplementalDone: boolean[] = $state(
		Array.from({ length: start.mainLift.supplemental.sets }, () => false)
	);
	let amrapReps = $state('');
	let comment = $state('');
	let submitting = $state(false);
	let saveError = $state('');
	// An incomplete session needs a second tap, so a stray thumb cannot finish it early
	let confirmingEarlyFinish = $state(false);
	let confirmTimer: ReturnType<typeof setTimeout> | undefined;
	let timer: SessionTimer = $state({ kind: 'idle' });
	// Resetting also needs a second tap, so a stray thumb on the clock cannot wipe it
	let confirmingReset = $state(false);
	let resetTimer: ReturnType<typeof setTimeout> | undefined;
	let now = $state(Date.now());

	type Draft = {
		warmup: boolean[];
		work: boolean[];
		supplemental: boolean[];
		amrapReps: string;
		comment: string;
		// Checked on its own, so a missing or broken timer does not cost the ticks
		timer?: unknown;
	};
	const draftKey = `session-${sessionId}`;
	const isBooleans = (value: unknown, length: number): boolean =>
		Array.isArray(value) && value.length === length && value.every((v) => typeof v === 'boolean');
	// A draft saved before the plan changed (e.g. another week template) is dropped
	const fitsPlan = (value: unknown): value is Draft => {
		const draft = value as Draft;
		return (
			typeof draft === 'object' &&
			draft !== null &&
			isBooleans(draft.warmup, warmupSets.length) &&
			isBooleans(draft.work, workSets.length) &&
			isBooleans(draft.supplemental, supplementalDone.length) &&
			typeof draft.amrapReps === 'string' &&
			typeof draft.comment === 'string'
		);
	};

	// Restored after mount, not during init, so server and client render the same markup
	let restored = $state(false);
	onMount(() => {
		const draft = readDraft<Draft | undefined>(browserStorage(), draftKey, undefined, fitsPlan);
		if (draft) {
			draft.warmup.forEach((done, i) => (warmupSets[i].done = done));
			draft.work.forEach((done, i) => (workSets[i].done = done));
			draft.supplemental.forEach((done, i) => (supplementalDone[i] = done));
			amrapReps = draft.amrapReps;
			comment = draft.comment;
			timer = restoreTimer(draft.timer, today());
		}
		restored = true;
		// The interval is paused while the phone sleeps; catch up as soon as the page is back
		const onVisible = (): void => {
			now = Date.now();
		};
		document.addEventListener('visibilitychange', onVisible);
		return () => {
			clearTimeout(confirmTimer);
			clearTimeout(resetTimer);
			document.removeEventListener('visibilitychange', onVisible);
		};
	});

	$effect(() => {
		if (!restored) return;
		writeDraft(browserStorage(), draftKey, {
			warmup: warmupSets.map((s) => s.done),
			work: workSets.map((s) => s.done),
			supplemental: [...supplementalDone],
			amrapReps,
			comment,
			timer
		} satisfies Draft);
	});

	$effect(() => {
		if (timer.kind !== 'running') return;
		now = Date.now();
		const tick = setInterval(() => (now = Date.now()), 1000);
		return () => clearInterval(tick);
	});

	const rest = $derived(restMs(timer, now));
	const total = $derived(totalMs(timer, now));

	function logSetNow(): void {
		timer = logSet(timer, Date.now());
	}

	function resetOnSecondTap(): void {
		clearTimeout(resetTimer);
		if (confirmingReset) {
			timer = { kind: 'idle' };
			confirmingReset = false;
			return;
		}
		confirmingReset = true;
		resetTimer = setTimeout(() => (confirmingReset = false), 4000);
	}

	// Correcting the reps of a set already logged is not a new set; 0 reps is a missed set, so it counts
	let amrapAtFocus = '';
	function logAmrapWhenFirstEntered(): void {
		if (parseWholeNumber(amrapAtFocus) === null && parseWholeNumber(amrapReps) !== null)
			logSetNow();
	}

	// Unticking a set is a correction, not a new set, so it leaves the rest running
	function logWhenChecked(event: Event & { currentTarget: HTMLInputElement }): void {
		if (event.currentTarget.checked) logSetNow();
	}

	const topSet = start.mainLift.sets[start.mainLift.sets.length - 1];

	const amrapTarget = topSet.isAmrap ? suggestedAmrapReps(topSet.weight, oneRepMax) : topSet.reps;

	const allSetsDone = $derived(
		workSets.every((s) => s.done || s.recordsReps) &&
			(!topSet.recordsReps || amrapReps !== '') &&
			supplementalDone.every(Boolean)
	);
	const totalCount = $derived(workSets.length + supplementalDone.length);
	const doneCount = $derived(
		workSets.filter((s) => (s.recordsReps ? amrapReps !== '' : s.done)).length +
			supplementalDone.filter(Boolean).length
	);
	const hasSupplemental = start.mainLift.supplemental.sets > 0;

	function confirmEarlyFinish(event: MouseEvent): void {
		if (allSetsDone || confirmingEarlyFinish) return;
		event.preventDefault();
		confirmingEarlyFinish = true;
		clearTimeout(confirmTimer);
		confirmTimer = setTimeout(() => (confirmingEarlyFinish = false), 4000);
	}

	// Enter on a phone keyboard would submit the whole session; move to the next field instead
	function focusNextOnEnter(event: KeyboardEvent & { currentTarget: HTMLFormElement }): void {
		if (event.key !== 'Enter' || !(event.target instanceof HTMLInputElement)) return;
		event.preventDefault();
		const fields = [
			...event.currentTarget.querySelectorAll<HTMLElement>(
				'input:not([type=hidden]):not(.visually-hidden), textarea'
			)
		];
		fields[fields.indexOf(event.target) + 1]?.focus();
	}
</script>

{#snippet checkMark()}
	<svg class="check" viewBox="0 0 24 24" aria-hidden="true">
		<path d="M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z" />
	</svg>
{/snippet}

<!-- Delegated from the fields inside; the form itself is not a control -->
<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<form
	action="?/complete"
	method="POST"
	onkeydown={focusNextOnEnter}
	use:enhance={({ formData }) => {
		formData.set('completed_date', today());
		// Read now, not at load: the other session's timer may have started after this page opened
		const partner = runningPartner(
			readDrafts(browserStorage(), 'session-'),
			sessionId,
			Date.now(),
			today()
		);
		formData.set('parallel_session_id', partner === undefined ? '' : String(partner));
		submitting = true;
		saveError = '';
		return async ({ result, update }) => {
			// Bad signal in the gym must not replace the form with an error page
			if (result.type === 'error') {
				saveError = 'Ikke lagret – sjekk nettet og prøv igjen.';
				submitting = false;
				confirmingEarlyFinish = false;
				return;
			}
			await update({ reset: false });
			if (result.type === 'success') {
				clearDrafts(browserStorage(), draftKey);
				// The summary replaces the form; start reading it from the top
				window.scrollTo({ top: 0 });
			}
			submitting = false;
		};
	}}
>
	<input type="hidden" name="session_id" value={sessionId} />
	<input type="hidden" name="training_max" value={trainingMax} />
	<input type="hidden" name="duration_seconds" value={durationSeconds(timer) ?? ''} />
	<input
		type="hidden"
		name="started_at"
		value={timer.kind === 'running' ? new Date(timer.startedAt).toISOString() : ''}
	/>
	<fieldset>
		{#if warmupSets.length > 0}
			<section class="card group">
				<h2 class="section-title">Oppvarming</h2>
				{#each warmupSets as set, index (index)}
					<label class="set warmup" class:done={set.done}>
						<input
							class="visually-hidden"
							type="checkbox"
							bind:checked={set.done}
							onchange={logWhenChecked}
						/>
						<span class="reps num">{set.reps}</span>
						<span class="times">×</span>
						<span class="weight num">{formatKg(set.weight)}</span>
						{@render checkMark()}
					</label>
				{/each}
			</section>
		{/if}

		<section class="card group">
			<h2 class="section-title">Arbeidssett</h2>
			{#each workSets as set, index (index)}
				{#if set.recordsReps}
					<label class="set amrap" class:done={amrapReps !== ''}>
						<span class="reps num">{set.reps}{set.isAmrap ? '+' : ''}</span>
						<span class="times">×</span>
						<span class="weight num">{formatKg(set.weight)}</span>
						<span class="visually-hidden">Antall reps du fikk på siste sett</span>
						<input
							class="num"
							type="text"
							inputmode="numeric"
							pattern="[0-9]*"
							enterkeyhint="next"
							name="top_set_actual_reps"
							placeholder="–"
							bind:value={amrapReps}
							onfocus={() => (amrapAtFocus = amrapReps)}
							onchange={logAmrapWhenFirstEntered}
						/>
					</label>
					<p class="hint">
						{#if set.isAmrap}
							Minst {formatReps(set.reps)}{amrapTarget > set.reps
								? `, prøv på ${amrapTarget}`
								: ''}. Skriv inn hvor mange du fikk.
						{:else}
							Skriv inn hvor mange reps du fikk av {set.reps}.
						{/if}
					</p>
				{:else}
					<label class="set" class:done={set.done}>
						<input
							class="visually-hidden"
							type="checkbox"
							bind:checked={set.done}
							onchange={logWhenChecked}
						/>
						<span class="reps num">{set.reps}</span>
						<span class="times">×</span>
						<span class="weight num">{formatKg(set.weight)}</span>
						{@render checkMark()}
					</label>
				{/if}
			{/each}
			<input type="hidden" name="top_set_number" value={workSets.length} />
			<input type="hidden" name="top_set_weight" value={topSet.weight} />
			<input type="hidden" name="top_set_reps" value={topSet.reps} />
			<input type="hidden" name="top_set_amrap" value={topSet.isAmrap} />
			<input type="hidden" name="top_set_records_reps" value={Boolean(topSet.recordsReps)} />
		</section>

		{#if hasSupplemental}
			<section class="card group">
				<h2 class="section-title">
					{mainLift.supplemental.name}
					<span class="muted num">
						{formatSupplemental(mainLift.supplemental)}
					</span>
				</h2>
				<div class="pills">
					{#each supplementalDone, index (index)}
						<label class="pill num" class:done={supplementalDone[index]}>
							<input
								class="visually-hidden"
								type="checkbox"
								bind:checked={supplementalDone[index]}
								onchange={logWhenChecked}
							/>
							<span class="visually-hidden">Sett</span>
							{index + 1}
						</label>
					{/each}
				</div>
			</section>
		{/if}
		<input
			type="hidden"
			name="supplemental_sets_done"
			value={hasSupplemental && supplementalDone.every(Boolean)}
		/>

		{#if plannedAssistance.length > 0}
			<section class="card group">
				<h2 class="section-title">Assistanse</h2>
				{#each plannedAssistance as planned, index (index)}
					{@const slot = `assistance-${index + 1}`}
					<div class="assistance">
						<input type="hidden" name="assistance_slot" value={slot} />
						<AssistanceSelect
							name={slot}
							draftKey={`${draftKey}-${slot}`}
							{exercises}
							planned={{ exerciseId: planned.exercise_id, sets: planned.sets, reps: planned.reps }}
							onSetLogged={logSetNow}
						/>
					</div>
				{/each}
			</section>
		{/if}

		<section class="card group">
			<label class="comment">
				<h2 class="section-title">Kommentar</h2>
				<textarea
					name="comment"
					rows="3"
					enterkeyhint="done"
					bind:value={comment}
					placeholder="Hvordan gikk det?"
				></textarea>
			</label>
		</section>
	</fieldset>

	<div class="submit-bar">
		{#if saveError}
			<p class="error save-error" role="alert">{saveError}</p>
		{:else if rest === undefined || total === undefined}
			<button
				type="button"
				class="btn btn-secondary"
				onclick={() => (timer = startTimer(timer, Date.now()))}
			>
				Start økt
			</button>
		{:else}
			<button
				type="button"
				class="clock"
				class:confirm={confirmingReset}
				onclick={resetOnSecondTap}
			>
				{#if confirmingReset}
					<span class="rest">Nullstill tid?</span>
					<span class="progress">Trykk igjen for å nullstille</span>
				{:else}
					<span class="rest num" role="timer">Pause {formatClock(rest)}</span>
					<span class="progress num" class:all-done={allSetsDone}>
						<span class="phrase">Totalt {formatClock(total)} ·</span>
						<span class="phrase"
							>{doneCount} av {totalCount} <span class="sets-word">sett</span></span
						>
					</span>
				{/if}
			</button>
		{/if}
		<button
			class="btn"
			class:confirm={confirmingEarlyFinish}
			type="submit"
			disabled={submitting}
			onclick={confirmEarlyFinish}
		>
			{#if submitting}
				Lagrer …
			{:else if confirmingEarlyFinish}
				Fullfør likevel?
			{:else}
				Fullfør økt
			{/if}
		</button>
	</div>
</form>

<style>
	fieldset {
		display: flex;
		flex-direction: column;
		gap: 1rem;
		margin: 0;
		padding: 0;
		border: 0;
		min-width: 0;
	}

	.group {
		padding: 0.75rem;
	}

	h2 {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0.5rem;
		margin: 0.25rem 0.25rem 0.75rem;
	}

	h2 .muted {
		font-weight: 600;
		letter-spacing: 0;
		text-transform: none;
		font-size: 0.9rem;
	}

	.set {
		display: grid;
		grid-template-columns: 3rem 1rem 1fr auto;
		align-items: center;
		min-height: 60px;
		padding: 0 0.75rem;
		border-radius: var(--radius-sm);
		cursor: pointer;
		user-select: none;
		font-size: 1.35rem;
		font-weight: 700;
	}

	.set + .set {
		margin-top: 0.25rem;
	}

	.set.warmup {
		font-size: 1.1rem;
		min-height: 52px;
		font-weight: 600;
	}

	.set:not(.amrap):active {
		background: var(--surface-2);
	}

	.set.done {
		background: var(--success-soft);
	}

	.times {
		color: var(--text-muted);
		font-weight: 400;
	}

	.check {
		width: 30px;
		height: 30px;
		padding: 3px;
		border: 2px solid var(--border-strong);
		border-radius: 50%;
		fill: transparent;
	}

	.done .check {
		background: var(--success);
		border-color: var(--success);
		fill: var(--surface);
	}

	.set:has(:focus-visible) {
		outline: 2px solid var(--accent);
	}

	.amrap {
		background: var(--accent-soft);
	}

	.amrap input {
		width: 4.5rem;
		height: 48px;
		text-align: center;
		font-size: 1.35rem;
		font-weight: 700;
	}

	.hint {
		margin: 0.4rem 0.75rem 0;
		font-size: 0.9rem;
		color: var(--text-muted);
	}

	.pills {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		padding: 0 0.25rem 0.25rem;
	}

	.pill {
		display: grid;
		place-items: center;
		width: 52px;
		height: 52px;
		border: 2px solid var(--border-strong);
		border-radius: 50%;
		font-size: 1.15rem;
		font-weight: 700;
		cursor: pointer;
		user-select: none;
	}

	.pill.done {
		background: var(--success);
		border-color: var(--success);
		color: var(--surface);
	}

	.pill:has(:focus-visible) {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}

	.assistance + .assistance {
		margin-top: 1rem;
		padding-top: 1rem;
		border-top: 1px solid var(--border);
	}

	.comment h2 {
		margin-bottom: 0.5rem;
	}

	textarea {
		display: block;
		width: 100%;
		resize: vertical;
	}

	.submit-bar {
		position: sticky;
		bottom: calc(var(--tabbar-height) + env(safe-area-inset-bottom) + 0.4rem);
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 1rem;
		margin-top: 1rem;
		padding: 0.4rem 0.4rem 0.4rem 1rem;
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: var(--radius);
		box-shadow: 0 4px 16px rgb(0 0 0 / 0.12);
	}

	.clock {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		min-width: 0;
		padding: 0;
		border: 0;
		background: none;
		color: inherit;
		font: inherit;
		text-align: left;
		cursor: pointer;
	}

	.clock.confirm .rest {
		color: var(--danger);
	}

	.rest {
		font-size: 1.35rem;
		font-weight: 800;
		line-height: 1.2;
	}

	.progress {
		color: var(--text-muted);
		font-size: 0.875rem;
		font-weight: 600;
	}

	.phrase {
		white-space: nowrap;
	}

	.progress.all-done {
		color: var(--success);
	}

	.save-error {
		margin: 0;
		font-weight: 600;
	}

	.btn.confirm {
		background: var(--danger);
		color: var(--on-accent);
	}

	.submit-bar .btn {
		min-height: 48px;
		padding-inline: 1.5rem;
		white-space: nowrap;
	}

	/* On narrow phones the timer needs the room */
	@media (max-width: 359px) {
		.sets-word {
			display: none;
		}

		.submit-bar .btn {
			padding-inline: 1rem;
		}
	}

	@media (min-width: 768px) {
		.submit-bar {
			bottom: 1rem;
		}
	}
</style>
