<script lang="ts">
	import Button from '#lib/ui/Button.svelte';
	import ArrowLeftIcon from 'phosphor-svelte/lib/ArrowLeftIcon';
	import DownloadSimpleIcon from 'phosphor-svelte/lib/DownloadSimpleIcon';
	import TrashIcon from 'phosphor-svelte/lib/TrashIcon';
	import WarningCircleIcon from 'phosphor-svelte/lib/WarningCircleIcon';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let confirm = $state('');
	let closing = $state(false);
	let failure = $state('');
	let unconfirmed = $state(false);
	const matches = $derived(!!data.email && confirm.trim().toLowerCase() === data.email.trim().toLowerCase());

	async function closeAccount(event: SubmitEvent) {
		event.preventDefault();
		if (!matches || closing) return;
		closing = true;
		failure = '';
		const csrf = document.cookie
			.split('; ')
			.find((c) => c.startsWith('dg.csrf='))
			?.slice('dg.csrf='.length);
		const response = await fetch('/auth/account', {
			method: 'DELETE',
			headers: { 'content-type': 'application/json', 'x-authfn-csrf': decodeURIComponent(csrf ?? '') },
			body: JSON.stringify({ confirm })
		}).catch(() => undefined);
		if (response?.ok) {
			window.location.assign('/closed-account?closed=1');
			return;
		}
		closing = false;
		if (!response) {
			// The connection dropped: the account may or may not be closed.
			unconfirmed = true;
			return;
		}
		const body = (await response.json().catch(() => null)) as { error?: { message?: string } } | null;
		failure = response.status === 503
			? 'Account closure is paused right now. Nothing was removed. Try again later.'
			: body?.error?.message && response.status === 400
				? body.error.message
				: 'Your account could not be closed. Your export copy is kept, and you can try again.';
	}
</script>

<svelte:head>
	<title>Your account · DearGather</title>
</svelte:head>

<a href="/dashboard" class="inline-flex items-center gap-1.5 text-sm text-muted no-underline hover:text-ink">
	<ArrowLeftIcon size={16} /> All invitations
</a>

<h1 class="mt-3 font-serif text-4xl font-normal">Your account</h1>
<p class="mt-2 text-muted">Signed in as <strong class="text-ink">{data.email}</strong></p>

<section class="mt-6 rounded-2xl border border-line bg-card p-5" aria-labelledby="export">
	<h2 id="export" class="ed-label flex items-center gap-2"><DownloadSimpleIcon size={16} /> Export your data</h2>
	<p class="ed-hint mt-2">
		Download your account record, then each invitation's settings, RSVPs and photos from the links inside it.
	</p>
	<div class="mt-3">
		<Button href="/dashboard/account.json" icon={DownloadSimpleIcon} data-sveltekit-reload>Export account data</Button>
	</div>
</section>

<section class="mt-6 rounded-2xl border border-danger/40 bg-card p-5" aria-labelledby="close">
	<h2 id="close" class="ed-label flex items-center gap-2 text-danger"><TrashIcon size={16} /> Close your account</h2>
	<div class="mt-3 flex gap-3 rounded-xl border border-danger/30 bg-danger/5 p-4 text-sm">
		<WarningCircleIcon size={20} class="mt-0.5 shrink-0 text-danger" />
		<div>
			<p>Closing your account can't be undone. It removes:</p>
			<ul class="mt-2 list-disc space-y-1 pl-5">
				<li>your account and every signed-in session,</li>
				<li>
					{data.invitationCount === 1 ? 'your invitation' : `all ${data.invitationCount} of your invitations`}, their guest lists,
					RSVPs and uploaded photos and music (published pages stop working),
				</li>
				<li>agent tokens and connected AI apps.</li>
			</ul>
			<p class="mt-3">
				First we keep a private copy of your account record, invitation settings, RSVPs and photos. For {data.exportDays} days
				you can download it from a link we email to <strong>{data.email}</strong>. After that it is deleted.
			</p>
		</div>
	</div>

	<form class="mt-4 max-w-md" onsubmit={closeAccount}>
		<label for="confirm-email" class="text-sm font-medium">Type your email address to confirm</label>
		<input
			id="confirm-email"
			name="confirm"
			type="email"
			autocomplete="off"
			bind:value={confirm}
			placeholder={data.email ?? ''}
			class="mt-1.5 h-10 w-full rounded-xl border border-line bg-paper px-3 font-sans"
		/>
		{#if failure}
			<p class="mt-2 text-sm text-danger" role="alert">{failure}</p>
		{:else if unconfirmed}
			<p class="mt-2 text-sm text-danger" role="alert">
				We couldn't confirm whether your account was closed. Sign in again to check: if your account still exists, you can try
				again from this page. If it was closed, <a class="underline underline-offset-4" href="/closed-account">get your export link here</a>.
			</p>
		{/if}
		<div class="mt-3">
			<Button type="submit" variant="danger" icon={TrashIcon} disabled={!matches || closing}>
				{closing ? 'Closing your account…' : 'Close my account'}
			</Button>
		</div>
	</form>
</section>
