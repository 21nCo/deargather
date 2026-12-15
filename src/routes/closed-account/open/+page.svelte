<script lang="ts">
	import { onMount } from 'svelte';
	import HostShell from '#lib/ui/HostShell.svelte';
	import type { PageProps } from './$types';

	let { form }: PageProps = $props();
	let token = $state('');
	let submitter = $state<HTMLFormElement>();

	// The secret is in the fragment so it never reaches server logs; send it once, in a POST body.
	onMount(() => {
		token = decodeURIComponent(location.hash.slice(1));
		history.replaceState(null, '', location.pathname);
		if (token && !form) queueMicrotask(() => submitter?.requestSubmit());
	});
</script>

<svelte:head>
	<title>Opening your export · DearGather</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<HostShell>
	<section class="mx-auto mt-[8vh] max-w-sm rounded-2xl border border-line bg-card p-6 sm:p-8">
		<h1 class="font-serif text-3xl font-normal">Your export</h1>
		{#if form && 'error' in form}
			<p class="mt-3 text-sm text-danger" role="alert">{form.error}</p>
			<p class="mt-3 text-sm"><a class="underline underline-offset-4" href="/closed-account">Ask for a new link</a></p>
		{:else}
			<form method="POST" bind:this={submitter}>
				<input type="hidden" name="token" value={token} />
				<p class="mt-3 text-sm text-muted">Opening your export…</p>
				<noscript><button type="submit" class="mt-3 underline">Continue</button></noscript>
			</form>
		{/if}
	</section>
</HostShell>
