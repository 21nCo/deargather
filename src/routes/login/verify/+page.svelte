<script lang="ts">
	import { legalPublished } from '#lib/legal.ts';
	import HostShell from '#lib/ui/HostShell.svelte';
	import { friendly, verifyCode } from '#lib/ui/auth-client.ts';
	import { safeNext } from '#lib/redirect.ts';
	import { campaignFrom } from '#lib/attribution.ts';
	import { onMount } from 'svelte';
	import Button from '#lib/ui/Button.svelte';
	import SignInIcon from 'phosphor-svelte/lib/SignInIcon';

	// Nothing happens until the person confirms: a link someone else forwarded must not
	// silently sign this browser into their account.
	let status = $state<'loading' | 'confirm' | 'working' | 'failed'>('loading');
	let error = $state('');
	let email = $state('');
	let code = '';
	let next = '/dashboard';
	let from: string | undefined;
	let retry = $state('/login');

	onMount(() => {
		const params = new URLSearchParams(location.hash.slice(1));
		// Drop the code from the address bar and history straight away.
		history.replaceState(null, '', location.pathname);
		email = params.get('email') ?? '';
		code = params.get('code') ?? '';
		next = safeNext(params.get('next'), '/dashboard');
		from = campaignFrom(params.get('from'));
		const retryParams = new URLSearchParams({ next });
		if (from) retryParams.set('from', from);
		retry = `/login?${retryParams}`;
		if (!email || !code) {
			status = 'failed';
			error = 'This sign-in link is incomplete.';
			return;
		}
		status = 'confirm';
	});

	async function confirm() {
		status = 'working';
		const r = await verifyCode(email, code, from);
		if (r.ok) location.replace(next);
		else {
			status = 'failed';
			error = friendly(r.error);
		}
	}
</script>

<svelte:head>
	<title>Signing in · DearGather</title>
	<meta name="robots" content="noindex" />
	<meta name="referrer" content="no-referrer" />
</svelte:head>

<HostShell fragmentLink>
	<section class="mx-auto mt-[8vh] max-w-sm rounded-2xl border border-line bg-card p-6 sm:p-8" aria-live="polite">
		{#if status === 'loading'}
			<h1 class="font-serif text-3xl font-normal">Checking your link…</h1>
		{:else if status === 'confirm'}
			<span class="grid size-11 place-items-center rounded-full bg-accent/15 text-accent"><SignInIcon size={22} /></span>
			<h1 class="mt-4 font-serif text-3xl font-normal">Sign in to DearGather?</h1>
			<p class="mt-2 text-sm text-muted">You'll be signed in as <strong class="font-medium break-all text-ink">{email}</strong>.</p>
			<p class="mt-1 text-sm text-muted">Only continue if you asked for this link yourself.</p>
			{#if legalPublished()}
				<p class="mt-2 text-sm text-muted">
					<a href="/privacy" target="_blank" rel="noopener" class="underline underline-offset-4">Privacy notice (opens in a new tab)</a>
					<span aria-hidden="true"> · </span>
					<a href="/terms" target="_blank" rel="noopener" class="underline underline-offset-4">Terms (opens in a new tab)</a>
				</p>
			{/if}
			<div class="mt-6 flex flex-wrap gap-2">
				<Button variant="primary" icon={SignInIcon} onclick={confirm}>Sign in</Button>
				<Button href="/" data-sveltekit-reload variant="ghost">Cancel</Button>
			</div>
		{:else if status === 'working'}
			<h1 class="font-serif text-3xl font-normal">Signing you in…</h1>
		{:else}
			<h1 class="font-serif text-3xl font-normal">That link didn't work</h1>
			<p class="mt-2 text-sm text-danger" role="alert">{error}</p>
			<Button href={retry} variant="primary" class="mt-6">Send a new code</Button>
		{/if}
	</section>
</HostShell>
