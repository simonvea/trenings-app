<script lang="ts">
	import type { PageProps } from './$types';
	import DayNav from '../day-nav.svelte';

	const { data, params }: PageProps = $props();
</script>

<div class="session-page">
	<DayNav date={params.date} previousId={data.previousId} nextId={data.nextId} />

	<div class="card empty">
		<p>Ingen økt denne dagen.</p>
		<p class="muted">Hviledag – eller bla til neste treningsdag.</p>
	</div>
</div>

<style>
	.session-page {
		max-width: 640px;
		margin: 0 auto;
	}

	.empty {
		padding: 1.5rem 1rem;
		text-align: center;
	}

	.empty p {
		margin: 0.25rem 0;
	}
</style>
