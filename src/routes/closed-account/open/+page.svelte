<script lang="ts">
	import { onMount } from 'svelte';
	import HostShell from '#lib/ui/HostShell.svelte';
	import type { PageProps } from './$types';

	let { form }: PageProps = $props();
	let token = $state('');
	let missing = $state(false);
	let submitter = $state<HTMLFormElement>();

	// The secret is in the fragment so it never reaches server logs; send it once, in a POST body.
	onMount(() => {
		const raw = location.hash.slice(1);
		history.replaceState(null, '', location.pathname);
		// Tokens are URL-safe base64; anything else (a cut-off or mangled link) can't be one.
		token = /^[A-Za-z0-9_-]{43}$/.test(raw) ? raw : '';
		if (!token) missing = true;
		else if (!form) queueMicrotask(() => submitter?.requestSubmit());
	});
</script>

<svelte:head>
	<title>Opening your export · DearGather</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<HostShell fragmentLink>
	<section class="mx-auto mt-[8vh] max-w-sm rounded-2xl border border-line bg-card p-6 sm:p-8">
		<h1 class="font-serif text-3xl font-normal">Your export</h1>
		{#if (form && 'error' in form) || missing}
			<p class="mt-3 text-sm text-danger" role="alert">
				{form && 'error' in form ? form.error : 'This link is incomplete. Open it straight from the email, or ask for a new one.'}
			</p>
			<p class="mt-3 text-sm"><a class="underline underline-offset-4" href="/closed-account">Ask for a new link</a></p>
		{:else}
			<form method="POST" bind:this={submitter}>
				<input type="hidden" name="token" value={token} />
				<p class="mt-3 text-sm text-muted">Opening your export…</p>
			</form>
			<noscript>
				<form method="POST" class="mt-3 grid gap-2">
					<label class="grid gap-1.5 text-sm">
						<span>Paste the part of the emailed link after <code>#</code></span>
						<input class="ed-input" name="token" autocomplete="off" required />
					</label>
					<button type="submit" class="underline">Open my export</button>
				</form>
			</noscript>
		{/if}
	</section>
</HostShell>
