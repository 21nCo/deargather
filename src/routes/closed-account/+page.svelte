<script lang="ts">
	import { enhance } from '$app/forms';
	import HostShell from '#lib/ui/HostShell.svelte';
	import Button from '#lib/ui/Button.svelte';
	import ArchiveIcon from 'phosphor-svelte/lib/ArchiveIcon';
	import DownloadSimpleIcon from 'phosphor-svelte/lib/DownloadSimpleIcon';
	import EnvelopeSimpleIcon from 'phosphor-svelte/lib/EnvelopeSimpleIcon';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let busy = $state(false);
	const date = new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeStyle: 'short', timeZone: 'UTC' });
	const size = (bytes: number) =>
		bytes < 1024 ? `${bytes} B` : bytes < 1024 * 1024 ? `${Math.round(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
	const fileName = (path: string) => path.slice(path.lastIndexOf('/') + 1);
	const fileUrl = (closure: string, path: string) =>
		`/closed-account/files/${encodeURIComponent(closure)}/${path.split('/').map(encodeURIComponent).join('/')}`;
</script>

<svelte:head>
	<title>Closed account export · DearGather</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<HostShell>
	<section class="mx-auto mt-[6vh] max-w-xl rounded-2xl border border-line bg-card p-6 sm:p-8">
		<span class="grid size-11 place-items-center rounded-full bg-accent/15 text-accent"><ArchiveIcon size={22} /></span>
		{#if data.exports}
			<h1 class="mt-4 font-serif text-3xl font-normal">Your closed account's data</h1>
			<p class="mt-1 text-sm text-muted">For <strong class="font-medium text-ink">{data.exports.email}</strong>.</p>
			{#if !data.exports.closures.length}
				<p class="mt-4">There is no export available for this address any more. Exports can be downloaded for 90 days after an account is closed, then they are deleted.</p>
			{/if}
			{#each data.exports.closures as closure (closure.id)}
				<div class="mt-6">
					<p class="text-sm">
						Closed {date.format(new Date(closure.closedAt))} UTC. Downloads stop at
						<strong>{date.format(new Date(closure.expiresAt))} UTC</strong>, and the copy is deleted after that.
					</p>
					<ul class="mt-3 divide-y divide-line rounded-xl border border-line">
						{#each closure.files as file (file.path)}
							<li class="flex items-center gap-3 px-3 py-2 text-sm">
								<span class="min-w-0 flex-1">
									<span class="block font-medium break-all">{fileName(file.path)}</span>
									<span class="block font-mono text-xs break-all text-muted">{file.path}</span>
								</span>
								<span class="shrink-0 text-muted">{size(file.bytes)}</span>
								<a
									class="inline-flex shrink-0 items-center gap-1 text-accent"
									href={fileUrl(closure.id, file.path)}
									download
									aria-label={`Download ${file.path}`}
								>
									<DownloadSimpleIcon size={16} /> Download
								</a>
							</li>
						{/each}
					</ul>
				</div>
			{/each}
			<p class="mt-6 text-sm text-muted">
				This page works on this device until {date.format(new Date(data.exports.linkExpiresAt))} UTC. After that, ask for a new link below.
			</p>
		{:else}
			<h1 class="mt-4 font-serif text-3xl font-normal">{data.closed ? 'Your account is closed' : 'Download a closed account’s data'}</h1>
			{#if data.closed}
				<p class="mt-2">
					A private copy of your data stays available for 90 days. To download it, use the link in the email we send to your
					account's address, or ask for a new link below.
				</p>
			{:else}
				<p class="mt-2 text-sm text-muted">
					For 90 days after an account is closed, its owner can download a private copy of its data. Enter the account's email
					address and we'll send a link.
				</p>
			{/if}
		{/if}

		{#if form && 'sent' in form}
			<p class="mt-6 rounded-xl border border-line bg-paper p-4 text-sm" role="status">
				If that address has a closed account with an export still available, we've emailed it a link. The link works for up to 24 hours, and never past the export's deadline.
			</p>
		{:else}
			<form
				method="POST"
				action="?/request"
				class="mt-6 grid gap-3"
				use:enhance={() => {
					busy = true;
					return async ({ update }) => {
						await update();
						busy = false;
					};
				}}
			>
				<label class="grid gap-1.5">
					<span class="ed-label">Email of the closed account</span>
					<input class="ed-input" type="email" name="email" autocomplete="email" required placeholder="you@example.com" />
				</label>
				{#if form && 'error' in form}
					<p class="text-sm text-danger" role="alert">{form.error}</p>
				{/if}
				<Button type="submit" variant={data.exports ? 'secondary' : 'primary'} icon={EnvelopeSimpleIcon} disabled={busy}>
					{busy ? 'Sending…' : 'Email me a link'}
				</Button>
			</form>
		{/if}
	</section>
</HostShell>
