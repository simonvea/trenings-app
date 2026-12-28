<script lang="ts">
	import type { Snippet } from 'svelte';
	import { resolve } from '$app/paths';
	import { addDays, formatDayHeading } from '$lib/date';

	type Props = {
		date: string;
		previousId: number | undefined;
		nextId: number | undefined;
		children?: Snippet;
	};

	const { date, previousId, nextId, children }: Props = $props();
</script>

<nav class="day-nav" aria-label="Velg dag">
	<a
		class="step"
		href={resolve(`/sessions/${previousId ?? addDays(date, -1)}`)}
		aria-label="Forrige økt"
	>
		<svg viewBox="0 0 24 24" aria-hidden="true"
			><path d="M15.4 7.4 14 6l-6 6 6 6 1.4-1.4-4.6-4.6z" /></svg
		>
	</a>
	<div class="day">
		<span class="date">{formatDayHeading(date)}</span>
		{#if children}
			<span class="muted">{@render children()}</span>
		{/if}
	</div>
	<a class="step" href={resolve(`/sessions/${nextId ?? addDays(date, 1)}`)} aria-label="Neste økt">
		<svg viewBox="0 0 24 24" aria-hidden="true"
			><path d="M8.6 16.6 10 18l6-6-6-6-1.4 1.4 4.6 4.6z" /></svg
		>
	</a>
</nav>

<style>
	.day-nav {
		display: grid;
		grid-template-columns: var(--tap) 1fr var(--tap);
		align-items: center;
		gap: 0.5rem;
		margin-bottom: 1rem;
	}

	.step {
		display: grid;
		place-items: center;
		width: var(--tap);
		height: var(--tap);
		border-radius: 50%;
		background: var(--surface);
		border: 1px solid var(--border);
		color: var(--text);
	}

	.step svg {
		width: 26px;
		height: 26px;
		fill: currentColor;
	}

	.day {
		display: flex;
		flex-direction: column;
		align-items: center;
		text-align: center;
	}

	.date {
		font-weight: 700;
		font-size: 1.05rem;
	}

	.day .muted {
		font-size: 0.875rem;
	}
</style>
