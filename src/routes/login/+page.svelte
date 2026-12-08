<script lang="ts">
	import { legalPublished } from '#lib/legal.ts';
	import HostShell from '#lib/ui/HostShell.svelte';
	import Button from '#lib/ui/Button.svelte';
	import EnvelopeSimpleIcon from 'phosphor-svelte/lib/EnvelopeSimpleIcon';
	import ArrowRightIcon from 'phosphor-svelte/lib/ArrowRightIcon';
	import ArrowLeftIcon from 'phosphor-svelte/lib/ArrowLeftIcon';
	import { friendly, sendCode, verifyCode } from '#lib/ui/auth-client.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let step = $state<'email' | 'code'>('email');
	let email = $state('');
	let code = $state('');
	let busy = $state(false);
	let error = $state('');
	let codeInput = $state<HTMLInputElement>();

	async function onSend(e: SubmitEvent) {
		e.preventDefault();
		busy = true;
		error = '';
		const r = await sendCode(email.trim(), data.next, data.from);
		busy = false;
		if (!r.ok) {
			error = friendly(r.error);
			return;
		}
		step = 'code';
		queueMicrotask(() => codeInput?.focus());
	}

	function restart() {
		step = 'email';
		code = '';
		error = '';
	}

	async function onVerify(e: SubmitEvent) {
		e.preventDefault();
		busy = true;
		error = '';
		const r = await verifyCode(email.trim(), code.replace(/\s/g, ''), data.from);
		if (!r.ok) {
			busy = false;
			error = friendly(r.error);
			return;
		}
		// Full navigation so the new session cookie is used everywhere.
		location.assign(data.next);
	}
</script>

<svelte:head>
	<title>Sign in · DearGather</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<HostShell>
	<section class="mx-auto mt-[8vh] max-w-sm rounded-2xl border border-line bg-card p-6 sm:p-8">
		<span class="grid size-11 place-items-center rounded-full bg-accent/15 text-accent"><EnvelopeSimpleIcon size={22} /></span>
		<h1 class="mt-4 font-serif text-3xl font-normal">{step === 'email' ? 'Sign in' : 'Check your email'}</h1>
		{#if !data.available}
			<p class="mt-2 text-sm text-muted">Sign-in is not available in this environment.</p>
		{:else if step === 'email'}
			<p class="mt-1 text-sm text-muted">We'll email you a 6-digit code. No password needed.</p>
			<form class="mt-6 grid gap-4" onsubmit={onSend}>
				<label class="grid gap-1.5">
					<span class="ed-label">Email</span>
					<input class="ed-input" type="email" name="email" autocomplete="email" placeholder="you@example.com" required bind:value={email} />
				</label>
				{#if legalPublished()}
					<p class="text-sm text-muted">
						We use your email to sign you in and send account or invitation notices. We remove inactive accounts after two years.
						<a href="/privacy" target="_blank" rel="noopener" class="underline underline-offset-4">Privacy notice (opens in a new tab)</a>
						<span aria-hidden="true"> · </span><a href="/terms" target="_blank" rel="noopener" class="underline underline-offset-4">Terms (opens in a new tab)</a>
					</p>
				{/if}
				<Button type="submit" variant="primary" icon={ArrowRightIcon} iconEnd block disabled={busy}>{busy ? 'Sending…' : 'Email me a code'}</Button>
			</form>
		{:else}
			<p class="mt-1 text-sm text-muted">
				We sent a code to <strong class="font-medium text-ink">{email}</strong>. It expires in 10 minutes.
			</p>
			<form class="mt-6 grid gap-4" onsubmit={onVerify}>
				<label class="grid gap-1.5">
					<span class="ed-label">6-digit code</span>
					<input
						bind:this={codeInput}
						class="ed-input text-center font-mono text-2xl tracking-[0.45em]"
						inputmode="numeric"
						autocomplete="one-time-code"
						pattern={'[0-9 ]{6,7}'}
						maxlength="7"
						required
						bind:value={code}
					/>
				</label>
				<Button type="submit" variant="primary" block disabled={busy}>{busy ? 'Checking…' : 'Sign in'}</Button>
				<Button variant="ghost" size="sm" icon={ArrowLeftIcon} onclick={restart}>Use a different email</Button>
			</form>
		{/if}
		{#if error}
			<p class="mt-4 text-sm text-danger" role="alert">{error}</p>
		{/if}
	</section>
</HostShell>
