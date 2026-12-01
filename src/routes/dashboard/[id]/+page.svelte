<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { enhance } from '$app/forms';
	import { locale } from '#lib/invitation/i18n.ts';
	import { browserTimeZone } from '#lib/invitation/time.ts';
	import Badge from '#lib/ui/Badge.svelte';
	import Button from '#lib/ui/Button.svelte';
	import IconButton from '#lib/ui/IconButton.svelte';
	import ArrowLeftIcon from 'phosphor-svelte/lib/ArrowLeftIcon';
	import PencilSimpleIcon from 'phosphor-svelte/lib/PencilSimpleIcon';
	import EyeIcon from 'phosphor-svelte/lib/EyeIcon';
	import GlobeIcon from 'phosphor-svelte/lib/GlobeIcon';
	import EyeSlashIcon from 'phosphor-svelte/lib/EyeSlashIcon';
	import CopyIcon from 'phosphor-svelte/lib/CopyIcon';
	import CheckIcon from 'phosphor-svelte/lib/CheckIcon';
	import ArrowSquareOutIcon from 'phosphor-svelte/lib/ArrowSquareOutIcon';
	import LinkSimpleIcon from 'phosphor-svelte/lib/LinkSimpleIcon';
	import TrashIcon from 'phosphor-svelte/lib/TrashIcon';
	import WarningCircleIcon from 'phosphor-svelte/lib/WarningCircleIcon';
	import CheckCircleIcon from 'phosphor-svelte/lib/CheckCircleIcon';
	import PencilSimpleLineIcon from 'phosphor-svelte/lib/PencilSimpleLineIcon';
	import SharePanel from './SharePanel.svelte';
	import UsersThreeIcon from 'phosphor-svelte/lib/UsersThreeIcon';
	import CaretRightIcon from 'phosphor-svelte/lib/CaretRightIcon';
	import RobotIcon from 'phosphor-svelte/lib/RobotIcon';
	import CalendarBlankIcon from 'phosphor-svelte/lib/CalendarBlankIcon';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const inv = $derived(data.invitation);
	const live = $derived(!!inv.publishedAt);
	const replies = $derived(data.replies);
	// Live with nothing new in the draft: publishing again would change nothing guests see.
	const upToDate = $derived(live && !inv.hasUnpublishedChanges);
	let copied = $state(false);
	let confirmText = $state('');
	let publishing = $state(false);
	// Delete errors show in the delete panel (opened for them); publish/unpublish errors by the share controls.
	const deleteError = $derived(form && 'action' in form && form.action === 'delete' ? form.error : '');
	const shareError = $derived(form && 'error' in form && !('action' in form) ? form.error : '');
	const slugError = $derived(form && 'action' in form && form.action === 'slug' ? form.error : '');
	let slugInput = $derived(form && 'action' in form && form.action === 'slug' ? form.slug : inv.slug);
	// Open when the page comes back with a link error, also when rendered on the server.
	let editingSlug = $derived(!!slugError);
	const host = $derived(new URL(data.origin).host);

	let timeZone = $state('UTC');
	onMount(() => {
		timeZone = browserTimeZone() ?? 'UTC';
	});
	const fmt = $derived(new Intl.DateTimeFormat(locale('en', inv.region), { dateStyle: 'medium', timeStyle: 'short', timeZone }));

	async function copyLink() {
		try {
			await navigator.clipboard.writeText(data.publicUrl);
			copied = true;
			setTimeout(() => (copied = false), 2000);
		} catch {
			copied = false;
		}
	}
</script>

<svelte:head>
	<title>{inv.title} · DearGather</title>
</svelte:head>

<a href="/dashboard" class="inline-flex items-center gap-1.5 text-sm text-muted no-underline hover:text-ink">
	<ArrowLeftIcon size={16} /> All invitations
</a>

<div class="mt-3 flex flex-wrap items-start justify-between gap-4">
	<div class="min-w-0">
		<div class="flex flex-wrap items-center gap-3">
			<h1 class="font-serif text-4xl font-normal">{inv.title}</h1>
			<Badge tone={live ? 'live' : 'draft'}>{live ? 'Live' : 'Draft'}</Badge>
		</div>
		<p class="mt-1 text-sm text-muted">{inv.template} template · edited {fmt.format(new Date(inv.updatedAt))}</p>
	</div>
	<div class="flex flex-wrap gap-2">
		<Button href="/dashboard/{inv.id}/edit" variant="primary" icon={PencilSimpleIcon}>Edit</Button>
		<Button href="/preview/{inv.id}" target="_blank" rel="noopener" icon={EyeIcon}>Preview</Button>
		<Button href="/dashboard/{inv.id}/guests" icon={UsersThreeIcon}>Guest list</Button>
	</div>
</div>

{#if data.publishRequest}
	{@const pr = data.publishRequest}
	<section class="mt-6 rounded-2xl border border-accent/60 bg-accent/10 p-5" aria-labelledby="request-h">
		<h2 id="request-h" class="flex items-center gap-2 font-medium"><RobotIcon size={18} class="text-accent" /> {pr.agentName} asked you to publish</h2>
		<p class="mt-1 text-sm text-muted">
			{fmt.format(new Date(pr.createdAt))}{#if pr.draftChanged} · the draft has changed since then{/if}. {#if upToDate}Guests already see this version, so you can dismiss the request.{:else}Check the preview, then publish below, or dismiss the request.{/if}
		</p>
		{#if pr.note}<p class="mt-3 rounded-xl bg-card px-4 py-3 text-sm whitespace-pre-line">“{pr.note}”</p>{/if}
		<div class="mt-3 flex flex-wrap gap-2">
			<Button href="/preview/{inv.id}" target="_blank" rel="noopener" icon={EyeIcon}>Review preview</Button>
			<form method="POST" action="?/dismissRequest" use:enhance>
				<Button type="submit" variant="ghost">Dismiss</Button>
			</form>
		</div>
	</section>
{/if}

<section class="mt-6 grid gap-4 {data.glance ? 'md:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]' : ''}" aria-label="At a glance">
	{#if data.glance}
		{@const g = data.glance}
		<div class="rounded-2xl border border-line bg-card p-5">
			<h2 class="ed-label flex items-center gap-2"><CalendarBlankIcon size={16} /> Events</h2>
			<p class="mt-2 flex flex-wrap items-baseline gap-x-2">
				<span class="font-serif text-3xl {g.daysLeft < 0 ? 'text-muted' : 'text-accent'}">{g.countdown}</span>
				<span class="text-sm text-muted">· main day {g.dateLabel}</span>
			</p>
			<ol class="mt-3 divide-y divide-line text-sm">
				{#each g.events as e (e.id)}
					<li class="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 py-2 {e.past ? 'text-muted' : ''}">
						<span class="min-w-0 flex-1 font-medium">{e.name}</span>
						{#if e.next}<Badge tone="live">{e.now ? 'Now' : 'Next'}</Badge>{/if}
						<span class="whitespace-nowrap text-muted">{e.dateLabel} · {e.timeLabel}</span>
					</li>
				{/each}
			</ol>
		</div>
	{/if}
	<a
		href="/dashboard/{inv.id}/rsvps"
		class="group flex flex-col rounded-2xl border border-line bg-card p-5 text-ink no-underline transition hover:border-accent"
	>
		<span class="ed-label flex items-center gap-2"><UsersThreeIcon size={16} /> Replies</span>
		{#if replies.total && !replies.counted}
			<span class="mt-2 text-sm text-muted">{replies.total} {replies.total === 1 ? 'reply' : 'replies'}</span>
		{:else if replies.total}
			<span class="mt-2 font-serif text-3xl [font-variant-numeric:lining-nums_tabular-nums]">{replies.people}</span>
			<span class="text-sm text-muted">{replies.people === 1 ? 'person' : 'people'} coming</span>
			<span class="mt-3 text-sm text-muted">
				{replies.coming} {replies.coming === 1 ? 'household' : 'households'} coming · {replies.declined} can't come
			</span>
		{:else}
			<span class="mt-2 text-sm text-muted">
				{#if !data.rsvpEnabled}RSVP is turned off for this invitation.{:else if !live}Guests can reply once you publish.{:else}No replies yet.{/if}
			</span>
		{/if}
		<span class="mt-auto flex items-center gap-1 pt-4 text-sm font-medium">
			{replies.total ? 'Replies, meals and CSV' : 'Open replies'}
			<CaretRightIcon size={16} class="transition group-hover:translate-x-0.5" />
		</span>
	</a>
</section>

<section class="mt-6 rounded-2xl border border-line bg-card p-5" aria-labelledby="share-h">
	<h2 id="share-h" class="ed-label flex items-center gap-2"><LinkSimpleIcon size={16} /> Invitation link</h2>
	<div class="mt-2 flex items-center gap-1 rounded-xl border border-line bg-paper py-1 pr-1 pl-3">
		<span class="min-w-0 flex-1 truncate font-mono text-sm" title={data.publicUrl}>{data.publicUrl}</span>
		{#if live}
			<IconButton icon={copied ? CheckIcon : CopyIcon} label={copied ? 'Copied' : 'Copy link'} onclick={copyLink} />
			<a
				href={data.publicUrl}
				target="_blank"
				rel="noopener"
				class="inline-grid size-9 place-items-center rounded-full text-muted hover:bg-line/50 hover:text-ink"
				aria-label="Open the live invitation"
				title="Open the live invitation"><ArrowSquareOutIcon size={18} /></a
			>
		{/if}
	</div>
	{#if form && 'slugChanged' in form && form.slugChanged}
		<p class="mt-2 flex items-center gap-1.5 text-sm text-ok" role="status"><CheckCircleIcon size={16} /> Link changed.</p>
	{/if}
	<details class="mt-2" bind:open={editingSlug}>
		<summary class="inline-flex cursor-pointer list-none items-center gap-1.5 text-sm text-muted select-none hover:text-ink">
			<PencilSimpleLineIcon size={16} /> Change link
		</summary>
		<form method="POST" action="?/slug" class="mt-3" use:enhance={() => async ({ result, update }) => {
			await update({ reset: false });
			if (result.type === 'success') editingSlug = false;
		}}>
			<label for="slug" class="sr-only">New link</label>
			<div class="flex flex-wrap items-center gap-2">
				<div class="flex min-w-0 flex-1 items-center rounded-xl border border-line bg-paper pl-3 focus-within:border-accent">
					<span class="shrink-0 font-mono text-sm text-muted">{host}/</span>
					<input
						id="slug"
						name="slug"
						bind:value={slugInput}
						autocomplete="off"
						autocapitalize="none"
						spellcheck="false"
						minlength="3"
						maxlength="200"
						aria-describedby="slug-help"
						aria-invalid={slugError ? 'true' : undefined}
						class="min-w-0 flex-1 bg-transparent py-2 pr-3 font-mono text-sm outline-none"
					/>
				</div>
				<Button type="submit" size="sm">Save link</Button>
			</div>
			<p id="slug-help" class="ed-hint mt-1.5">
				{#if live}The current link stops working as soon as you change it, including QR codes already printed.{:else}Lowercase letters, numbers and hyphens.{/if}
			</p>
			{#if slugError}<p class="mt-1.5 text-sm text-danger" role="alert">{slugError}</p>{/if}
		</form>
	</details>
	{#if !live}
		<p class="ed-hint mt-2">Guests can open this link once you publish.</p>
	{:else if inv.hasUnpublishedChanges}
		<p class="mt-2 flex items-center gap-1.5 text-sm text-accent"><WarningCircleIcon size={16} /> You have changes that aren't live yet.</p>
	{:else}
		<p class="ed-hint mt-2">Guests see your latest version. Edits stay in the draft until you publish them.</p>
	{/if}
	{#if data.replyRegionNotice}
		<p id="reply-region-notice" class="mt-3 rounded-xl border border-accent/40 bg-accent/10 p-3 text-sm">
			The region controls how guests’ local phone numbers are read. Ask guests who already replied to use their original browser when updating their RSVP.
		</p>
	{/if}

	<div class="mt-4 flex flex-wrap gap-2 border-t border-line pt-4">
		{#if upToDate}
			<span id="publish-state" tabindex="-1" class="inline-flex h-10 items-center gap-2 rounded-full border border-line px-4 text-[0.95rem] font-medium text-ok outline-none">
				<CheckCircleIcon size={18} /> Up to date
			</span>
		{:else}
			<form method="POST" action="?/publish" use:enhance={() => {
				publishing = true;
				return async ({ result, update }) => {
					// Reload the page data on any outcome: after a 409 the draft changed, and the form must
					// carry the new version (and the page show the new state) before publishing again.
					await update({ refreshAll: true });
					publishing = false;
					// A successful publish swaps this form for the "Up to date" status; keep focus there
					// rather than letting it fall back to the top of the page.
					if (result.type === 'success') {
						await tick();
						document.getElementById('publish-state')?.focus();
					}
				};
			}}>
				<input type="hidden" name="version" value={inv.version} />
				<Button type="submit" variant="primary" icon={GlobeIcon} disabled={publishing} aria-describedby={data.replyRegionNotice ? 'reply-region-notice' : undefined}>
					{publishing ? 'Publishing…' : live ? 'Publish changes' : 'Publish'}
				</Button>
			</form>
		{/if}
		{#if live}
			<form method="POST" action="?/unpublish" use:enhance>
				<Button type="submit" icon={EyeSlashIcon}>Unpublish</Button>
			</form>
		{/if}
	</div>
	{#if form && 'published' in form}<p class="mt-3 flex items-center gap-1.5 text-sm text-ok" role="status"><CheckCircleIcon size={16} /> Published. Guests now see this version.</p>{/if}
	{#if form && 'unpublished' in form}<p class="mt-3 text-sm text-muted" role="status">Unpublished. The link no longer opens.</p>{/if}
	{#if shareError}<p class="mt-3 flex items-center gap-1.5 text-sm text-danger" role="alert"><WarningCircleIcon size={16} /> {shareError}</p>{/if}
</section>


{#if live && data.share}
	<SharePanel url={data.publicUrl} slug={inv.slug} {...data.share} linkCopied={copied} {copyLink} />
{/if}

<details class="group mt-10 rounded-2xl border border-line" open={!!deleteError}>
	<summary class="flex cursor-pointer list-none items-center gap-2 px-5 py-4 text-sm text-muted select-none hover:text-danger">
		<TrashIcon size={16} /> Delete this invitation
	</summary>
	<div class="border-t border-line px-5 py-4">
		<p class="text-sm text-muted">This removes the invitation, its photos and music, and its link for good.</p>
		<form method="POST" action="?/delete" class="mt-3 flex flex-wrap items-center gap-2" use:enhance>
			<label class="sr-only" for="confirm">Type delete to confirm</label>
			<input id="confirm" name="confirm" placeholder="Type delete" autocomplete="off" bind:value={confirmText} class="ed-input max-w-48" />
			<Button type="submit" variant="danger" icon={TrashIcon} disabled={confirmText !== 'delete'}>Delete</Button>
		</form>
		{#if deleteError}<p class="mt-3 text-sm text-danger" role="alert">{deleteError}</p>{/if}
	</div>
</details>
