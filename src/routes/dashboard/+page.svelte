<script lang="ts">
	import { onMount, tick, untrack } from 'svelte';
	import { enhance } from '$app/forms';
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { locale, OCCASION_LABELS } from '#lib/invitation/i18n.ts';
	import { OCCASIONS } from '#lib/invitation/schema.ts';
	import { browserTimeZone } from '#lib/invitation/time.ts';
	import Badge from '#lib/ui/Badge.svelte';
	import Button from '#lib/ui/Button.svelte';
	import PlusIcon from 'phosphor-svelte/lib/PlusIcon';
	import DownloadSimpleIcon from 'phosphor-svelte/lib/DownloadSimpleIcon';
	import CalendarBlankIcon from 'phosphor-svelte/lib/CalendarBlankIcon';
	import UsersThreeIcon from 'phosphor-svelte/lib/UsersThreeIcon';
	import CaretRightIcon from 'phosphor-svelte/lib/CaretRightIcon';
	import EnvelopeOpenIcon from 'phosphor-svelte/lib/EnvelopeOpenIcon';
	import XIcon from 'phosphor-svelte/lib/XIcon';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let creating = $state(false);
	let browserLocale = $state('');
	let browserZone = $state('');
	onMount(() => {
		browserLocale = navigator.language;
		browserZone = browserTimeZone() ?? '';
	});
	// With invitations already listed, the form opens from the header control: a link to `?new` that
	// works without JavaScript, enhanced to open in place. It also opens for a failed create. Kept as
	// state rather than derived from `form`: SvelteKit clears `form` for a tick before a repeated
	// error, which would otherwise close and rebuild the form under the focused field.
	let formOpen = $state(untrack(() => page.url.searchParams.has('new') || !!form?.error));
	// A result whose error the host closed; its error and values stay hidden when the form reopens.
	let dismissed = $state.raw<typeof form>(null);
	const shown = $derived(form && form !== dismissed ? form : null);
	const values = $derived((shown?.values ?? {}) as Record<string, string>);
	let firstInput = $state<HTMLSelectElement>();

	$effect(() => {
		if (form?.error && form !== dismissed) formOpen = true;
	});

	// `?new` changing on a mounted page (back/forward, another link) opens or closes the form to match,
	// except that a fresh error keeps it open: a failed enhanced create navigates to `/dashboard`.
	let urlNew = untrack(() => page.url.searchParams.has('new'));
	// Set while closeForm's own navigation drops `?new`: the form is already closed, and the host may
	// have reopened it before that navigation finished.
	let closing = false;
	$effect(() => {
		const next = page.url.searchParams.has('new');
		if (next !== urlNew) {
			urlNew = next;
			if (!closing) formOpen = next || untrack(() => !!form?.error && form !== dismissed);
		}
	});

	/** A plain click on one of the form's links; modified clicks keep the browser's own behaviour. */
	const plainClick = (event: MouseEvent) =>
		!(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0);

	async function openForm(event: MouseEvent) {
		if (!plainClick(event)) return;
		event.preventDefault();
		formOpen = true;
		await tick();
		firstInput?.focus();
	}

	async function closeForm(event: MouseEvent) {
		if (!plainClick(event)) return;
		event.preventDefault();
		formOpen = false;
		dismissed = form;
		// Drop `?new` with a real navigation that replaces this history entry, so reload and Back
		// both find the form closed.
		if (page.url.searchParams.has('new')) {
			closing = true;
			try {
				await goto('/dashboard', { replace: true, reset: false });
			} finally {
				closing = false;
			}
		}
		await tick();
		if (!formOpen) document.getElementById('new-invitation-button')?.focus();
	}
	const dateOptions = { day: 'numeric', month: 'short', year: 'numeric' } as const;
	const updatedDate = {
		IN: new Intl.DateTimeFormat(locale('en', 'IN'), dateOptions),
		US: new Intl.DateTimeFormat(locale('en', 'US'), dateOptions)
	};
</script>

<svelte:head>
	<title>Your invitations · DearGather</title>
</svelte:head>

<div class="flex flex-wrap items-end justify-between gap-3">
	<div>
		<h1 class="font-serif text-4xl font-normal">Your invitations</h1>
		<p class="mt-1 text-sm text-muted">Create, edit and share your invitations.</p>
	</div>
	<div class="flex flex-wrap gap-2">
		<Button href="/dashboard/account.json" icon={DownloadSimpleIcon} data-sveltekit-reload>Export account data</Button>
		{#if data.invitations.length}
			<Button id="new-invitation-button" href="?new#new-invitation" variant="primary" icon={PlusIcon} onclick={openForm} aria-expanded={formOpen}>New invitation</Button>
		{/if}
	</div>
</div>

{#snippet createForm()}
	<form
		method="POST"
		action="?/create"
		class="grid gap-4 sm:grid-cols-2"
		use:enhance={() => {
			creating = true;
			return async ({ update }) => {
				await update();
				creating = false;
			};
		}}
	>
		<input type="hidden" name="locale" value={browserLocale} />
		<input type="hidden" name="timezone" value={browserZone} />
		<div class="grid gap-1.5">
			<label for="create-occasion" class="ed-label">Occasion</label>
			<select bind:this={firstInput} id="create-occasion" name="occasion" value={values.occasion ?? 'wedding'} class="ed-input">
				{#each OCCASIONS as occasion (occasion)}
					<option value={occasion}>{OCCASION_LABELS[occasion]}</option>
				{/each}
			</select>
		</div>
		<label class="grid gap-1.5">
			<span class="ed-label">First name</span>
			<input name="partner1" required maxlength="60" placeholder="Meera" value={values.partner1 ?? ''} class="ed-input" />
		</label>
		<label class="grid gap-1.5">
			<span class="ed-label">Second name <span class="font-normal text-muted">(optional)</span></span>
			<input name="partner2" maxlength="60" placeholder="Karthik" value={values.partner2 ?? ''} class="ed-input" />
		</label>
		<label class="grid gap-1.5">
			<span class="ed-label">Date</span>
			<input name="date" type="date" required value={values.date ?? ''} class="ed-input" />
		</label>
		<div class="flex flex-wrap gap-2 sm:col-span-2">
			<Button type="submit" variant="primary" icon={PlusIcon} disabled={creating}>{creating ? 'Creating…' : 'Create invitation'}</Button>
			{#if data.invitations.length}<Button href="/dashboard" variant="ghost" onclick={closeForm}>Cancel</Button>{/if}
		</div>
		{#if shown?.error}<p class="text-sm text-danger sm:col-span-2" role="alert">{shown.error}</p>{/if}
	</form>
{/snippet}

{#if data.invitations.length}
	{#if formOpen}
		<section id="new-invitation" class="mt-6 rounded-2xl border border-accent/50 bg-card p-5 sm:p-6" aria-labelledby="new-inv">
			<div class="mb-5 flex items-center justify-between gap-2">
				<h2 id="new-inv" class="font-serif text-2xl font-normal">New invitation</h2>
				<a
					href="/dashboard"
					onclick={closeForm}
					class="inline-grid size-9 shrink-0 place-items-center rounded-full text-muted no-underline transition hover:bg-line/50 hover:text-ink"
					aria-label="Close"
					title="Close"><XIcon size={18} /></a
				>
			</div>
			{@render createForm()}
		</section>
	{/if}
	<ul class="mt-6 grid gap-3 sm:grid-cols-2">
		{#each data.invitations as inv (inv.id)}
			<li>
				<a
					href="/dashboard/{inv.id}"
					class="group flex items-center gap-4 rounded-2xl border border-line bg-card p-3 no-underline transition hover:border-accent/70 hover:shadow-sm"
				>
					<span
						class="grid h-24 w-[4.5rem] shrink-0 place-items-center overflow-hidden rounded-xl border border-line bg-line/50 font-serif text-xl text-muted"
						style={inv.tile && !inv.cover ? `background:${inv.tile.background};color:${inv.tile.text}` : undefined}
					>
						{#if inv.cover}<img src={inv.cover} alt="" class="h-full w-full object-cover" loading="lazy" />{:else}{inv.monogram}{/if}
					</span>
					<span class="grid min-w-0 flex-1 gap-1">
						<span class="flex items-center justify-between gap-2">
							<span class="truncate font-serif text-xl">{inv.title}</span>
							<Badge tone={inv.published ? 'live' : 'draft'}>{inv.published ? 'Live' : 'Draft'}</Badge>
						</span>
						{#if inv.date}
							<span class="flex items-center gap-1.5 text-sm">
								<CalendarBlankIcon size={15} class="shrink-0 text-muted" />
								<span class="truncate">{inv.date.label}</span>
								<span class="shrink-0 {inv.date.past ? 'text-muted' : 'text-accent'}">· {inv.date.countdown}</span>
							</span>
						{/if}
						<span class="flex items-center gap-1.5 text-sm text-muted">
							<UsersThreeIcon size={15} class="shrink-0" />
							{#if inv.replies.total}
								<span class="truncate"
									>{inv.replies.total} {inv.replies.total === 1 ? 'reply' : 'replies'}{#if inv.replies.counted}
										· {inv.replies.people} {inv.replies.people === 1 ? 'person' : 'people'} coming{/if}</span
								>
							{:else}
								<span class="truncate">{!inv.replies.enabled ? 'RSVP is off' : inv.published ? 'No replies yet' : 'Replies open once published'}</span>
							{/if}
						</span>
						<span class="truncate text-xs text-muted">{inv.template} · edited {updatedDate[inv.region].format(new Date(inv.updatedAt))}</span>
						{#if inv.publishRequested}<span><Badge tone="warning">Publish requested</Badge></span>{/if}
					</span>
					<CaretRightIcon size={18} class="shrink-0 text-muted transition group-hover:translate-x-0.5" />
				</a>
			</li>
		{/each}
	</ul>
{:else}
	<section id="new-invitation" class="mt-8 rounded-2xl border border-line bg-card p-5 sm:p-8" aria-labelledby="new-inv">
		<div class="grid justify-items-center gap-2 text-center">
			<EnvelopeOpenIcon size={36} weight="light" class="text-accent" />
			<h2 id="new-inv" class="font-serif text-2xl font-normal">Create your first invitation</h2>
			<p class="max-w-sm text-sm text-muted">You can edit the details before you publish.</p>
		</div>
		<div class="mt-6 border-t border-line pt-6">{@render createForm()}</div>
	</section>
{/if}
