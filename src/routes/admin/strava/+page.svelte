<script lang="ts">
	import { enhance } from '$app/forms';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const problems: Record<string, string> = {
		'ikke-satt-opp': 'Strava er ikke satt opp på serveren.',
		'ugyldig-state': 'Tilkoblingen kunne ikke bekreftes. Start på nytt.',
		avbrutt: 'Du avbrøt tilkoblingen på Strava.',
		'mangler-kode': 'Strava sendte ikke med en kode. Start på nytt.',
		'mangler-skrivetilgang': 'Du må la appen lagre aktiviteter for at opplastingen skal virke.',
		avvist: 'Strava avviste tilkoblingen. Prøv igjen.'
	};
	const problem = $derived(
		data.problem
			? Object.hasOwn(problems, data.problem)
				? problems[data.problem]
				: 'Noe gikk galt.'
			: undefined
	);
</script>

<section class="card strava">
	<h2 class="section-title">Strava</h2>
	{#if !data.configured}
		<p class="muted">
			Strava er ikke satt opp. Sett STRAVA_CLIENT_ID, STRAVA_CLIENT_SECRET og STRAVA_REDIRECT_URI.
		</p>
	{:else}
		{#if problem}
			<p class="error" role="alert">{problem}</p>
		{/if}
		{#if form?.stravaError}
			<p class="error" role="alert">{form.stravaError}</p>
		{/if}
		{#if data.connected}
			<p>Koblet til Strava. Fullførte økter lastes opp automatisk.</p>
			<form method="POST" action="?/disconnect" use:enhance>
				<button type="submit">Koble fra</button>
			</form>
			<p class="muted">
				Fjerner bare tilkoblingen her. Appen kan også fjernes under Strava-innstillinger.
			</p>
		{:else}
			<p>Ikke koblet til. Fullførte økter lastes ikke opp.</p>
			<form method="POST" action="?/connect">
				<button type="submit">Koble til Strava</button>
			</form>
		{/if}
	{/if}
</section>

<style>
	.strava {
		padding: 1rem;
		max-width: 640px;
	}

	.error {
		color: var(--danger);
		font-weight: 600;
	}
</style>
