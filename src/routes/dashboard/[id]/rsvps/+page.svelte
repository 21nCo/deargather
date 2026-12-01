<script lang="ts">
	import { onMount } from 'svelte';
	import { enhance } from '$app/forms';
	import { locale } from '#lib/invitation/i18n.ts';
	import { browserTimeZone } from '#lib/invitation/time.ts';
	import Button from '#lib/ui/Button.svelte';
	import IconButton from '#lib/ui/IconButton.svelte';
	import ArrowLeftIcon from 'phosphor-svelte/lib/ArrowLeftIcon';
	import DownloadSimpleIcon from 'phosphor-svelte/lib/DownloadSimpleIcon';
	import TrashIcon from 'phosphor-svelte/lib/TrashIcon';
	import UsersThreeIcon from 'phosphor-svelte/lib/UsersThreeIcon';
	import ForkKnifeIcon from 'phosphor-svelte/lib/ForkKnifeIcon';
	import UserListIcon from 'phosphor-svelte/lib/UserListIcon';
	import WarningCircleIcon from 'phosphor-svelte/lib/WarningCircleIcon';
	import MagnifyingGlassIcon from 'phosphor-svelte/lib/MagnifyingGlassIcon';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const inv = $derived(data.invitation);
	const s = $derived(data.summary);
	let timeZone = $state('UTC');
	onMount(() => {
		timeZone = browserTimeZone() ?? 'UTC';
	});
	const fmt = $derived(new Intl.DateTimeFormat(locale('en', inv.region), { dateStyle: 'medium', timeStyle: 'short', timeZone }));
	const people = (n: number) => `${n} ${n === 1 ? 'person' : 'people'}`;

	// Filters for the guest list (client-side; one invitation has at most a few thousand replies).
	let query = $state('');
	let status = $state<'all' | 'coming' | 'declined'>('all');
	/** A function id: only households coming to it. */
	let eventFilter = $state('');
	const needle = $derived(query.trim().toLowerCase());
	const digits = $derived(needle.replace(/\D/g, ''));
	const shown = $derived(
		data.replies.filter((r) => {
			const coming = r.counts.some((n) => n > 0);
			if (status === 'coming' && !coming) return false;
			if (status === 'declined' && coming) return false;
			if (eventFilter) {
				const i = data.events.findIndex((e) => e.id === eventFilter);
				if (i < 0 || !r.counts[i]) return false;
			}
			if (!needle) return true;
			return (
				r.name.toLowerCase().includes(needle) ||
				(digits.length >= 3 && r.phone.replace(/\D/g, '').includes(digits)) ||
				(r.message ?? '').toLowerCase().includes(needle)
			);
		})
	);
	const filtering = $derived(!!needle || status !== 'all' || !!eventFilter);
	function clearFilters() {
		query = '';
		status = 'all';
		eventFilter = '';
	}
</script>

<svelte:head>
	<title>Replies · {inv.title} · DearGather</title>
</svelte:head>

<a href="/dashboard/{inv.id}" class="inline-flex items-center gap-1.5 text-sm text-muted no-underline hover:text-ink">
	<ArrowLeftIcon size={16} /> {inv.title}
</a>

<div class="mt-3 flex flex-wrap items-end justify-between gap-4">
	<div>
		<h1 class="font-serif text-4xl font-normal">Replies</h1>
		<p class="mt-1 text-sm text-muted">
			{#if !inv.rsvpEnabled}RSVP is turned off for this invitation (Edit → RSVP settings).
			{:else if !inv.live}Guests can reply once you publish.
			{:else}Guests reply on the invitation page. Each phone number counts once. Guests can change their reply from the phone or browser they replied from; to let someone answer again from elsewhere, remove their reply.{/if}
		</p>
	</div>
	{#if s.replies}
		<Button href="/dashboard/{inv.id}/rsvps.csv" icon={DownloadSimpleIcon} download>Download CSV</Button>
	{/if}
</div>

<dl class="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
	{#each [['People coming', s.people], ['Households coming', s.coming], ["Can't come", s.declined], ['Replies', s.replies]] as [label, value] (label)}
		<div class="rounded-2xl border border-line bg-card p-4">
			<dt class="text-sm text-muted">{label}</dt>
			<dd class="mt-1 font-serif text-3xl [font-variant-numeric:lining-nums_tabular-nums]">{value}</dd>
		</div>
	{/each}
</dl>

<div class="mt-4 grid gap-4 md:grid-cols-2">
	<section class="rounded-2xl border border-line bg-card p-5" aria-labelledby="by-event">
		<h2 id="by-event" class="ed-label flex items-center gap-2"><UsersThreeIcon size={16} /> Headcount by function</h2>
		<table class="mt-3 w-full text-sm">
			<thead class="sr-only"><tr><th>Function</th><th>Households</th><th>People</th></tr></thead>
			<tbody>
				{#each s.events as e (e.id)}
					<tr class="border-t border-line first:border-0">
						<th scope="row" class="py-2 text-left font-normal">{e.name}</th>
						<td class="py-2 text-right text-muted">{e.households} {e.households === 1 ? 'household' : 'households'}</td>
						<td class="py-2 pl-4 text-right font-medium tabular-nums">{people(e.people)}</td>
					</tr>
				{/each}
			</tbody>
		</table>
	</section>

	<section class="rounded-2xl border border-line bg-card p-5" aria-labelledby="meals">
		<h2 id="meals" class="ed-label flex items-center gap-2"><ForkKnifeIcon size={16} /> Meals</h2>
		{#if s.meals.length}
			<table class="mt-3 w-full text-sm">
				<thead class="sr-only"><tr><th>Meal</th><th>People</th></tr></thead>
				<tbody>
					{#each s.meals as m (m.meal)}
						<tr class="border-t border-line first:border-0">
							<th scope="row" class="py-2 text-left font-normal">{m.meal}</th>
							<td class="py-2 text-right font-medium tabular-nums">{people(m.people)}</td>
						</tr>
					{/each}
				</tbody>
			</table>
			<p class="ed-hint mt-2">Each household counts at its largest party across the functions.</p>
		{:else}
			<p class="ed-hint mt-3">No meal choices yet.</p>
		{/if}
	</section>
</div>

<section class="mt-4 rounded-2xl border border-line bg-card p-5" aria-labelledby="guests">
	<h2 id="guests" class="ed-label flex items-center gap-2"><UserListIcon size={16} /> Guests</h2>
	{#if form && 'error' in form}<p class="mt-3 flex items-center gap-1.5 text-sm text-danger" role="alert"><WarningCircleIcon size={16} /> {form.error}</p>{/if}
	{#if form && 'deleted' in form}<p class="mt-3 text-sm text-muted" role="status">Reply removed.</p>{/if}

	{#if data.replies.length}
		<div class="mt-3 flex flex-wrap items-center gap-2">
			<label class="relative w-full sm:w-auto sm:min-w-48 sm:flex-1">
				<span class="sr-only">Search replies</span>
				<MagnifyingGlassIcon size={16} class="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" />
				<input type="search" bind:value={query} placeholder="Search names, phones, messages" autocomplete="off" class="ed-input w-full pl-9" />
			</label>
			<label class="sr-only" for="status-filter">Show</label>
			<select id="status-filter" bind:value={status} class="ed-input w-auto flex-1 sm:flex-none">
				<option value="all">Everyone</option>
				<option value="coming">Coming</option>
				<option value="declined">Can't come</option>
			</select>
			{#if data.events.length > 1}
				<label class="sr-only" for="event-filter">Function</label>
				<select id="event-filter" bind:value={eventFilter} class="ed-input w-auto min-w-0 flex-1 sm:flex-none">
					<option value="">All functions</option>
					{#each data.events as e (e.id)}<option value={e.id}>Coming to {e.name}</option>{/each}
				</select>
			{/if}
		</div>
		{#if filtering}
			<p class="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted" role="status">
				{shown.length} of {data.replies.length} {data.replies.length === 1 ? 'reply' : 'replies'}
				<button type="button" class="text-ink underline underline-offset-2 hover:text-accent" onclick={clearFilters}>Clear</button>
			</p>
		{/if}
		{#if !shown.length}<p class="ed-hint mt-4">No replies match.</p>{/if}
		<ul class="mt-3 divide-y divide-line">
			{#each shown as r (r.id)}
				<li class="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-4 gap-y-2 py-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_auto]">
					<div class="min-w-0">
						<p class="font-medium">{r.name}</p>
						<p class="text-sm text-muted"><a href="tel:{r.phone}" class="font-mono whitespace-nowrap text-muted no-underline hover:text-ink">{r.phoneDisplay}</a> · <span class="whitespace-nowrap">{fmt.format(new Date(r.updatedAt))}</span></p>
						{#if r.message}<p class="mt-2 text-sm whitespace-pre-line">“{r.message}”</p>{/if}
					</div>
					<ul class="order-last col-span-2 flex min-w-0 flex-wrap gap-1.5 text-sm sm:order-none sm:col-span-1" aria-label="Functions">
						{#each data.events as e, ei (e.id)}
							{@const n = r.counts[ei]}
							<li class="flex max-w-full rounded-full border px-2.5 py-0.5 {n ? 'border-accent/50 text-ink' : 'border-line text-muted line-through decoration-muted/50'}" title={e.name}>
								<span class="truncate">{e.name}</span>{#if n}<span class="shrink-0 whitespace-pre">{` · ${n}`}</span>{/if}<span class="sr-only">{n ? ` (${people(n)})` : " (can't come)"}</span>
							</li>
						{/each}
						{#if r.meal}<li class="max-w-full truncate rounded-full bg-line/50 px-2.5 py-0.5 text-muted" title={r.meal}>{r.meal}</li>{/if}
					</ul>
					<form
						method="POST"
						action="?/delete"
						class="-mt-1.5 -mr-1.5"
						use:enhance={({ cancel }) => {
							if (!confirm(`Remove the reply from ${r.name}?`)) cancel();
						}}
					>
						<input type="hidden" name="id" value={r.id} />
						<IconButton type="submit" icon={TrashIcon} tone="quiet-danger" size="sm" label="Remove the reply from {r.name}" />
					</form>
				</li>
			{/each}
		</ul>
	{:else}
		<p class="ed-hint mt-3">No replies yet.</p>
	{/if}
</section>
