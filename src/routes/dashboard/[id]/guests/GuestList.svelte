<script lang="ts">
	import { enhance } from '$app/forms';
	import { untrack } from 'svelte';
	import { SvelteMap, SvelteSet } from 'svelte/reactivity';
	import type { Region } from '#lib/invitation/schema.ts';
	import Badge from '#lib/ui/Badge.svelte';
	import Button from '#lib/ui/Button.svelte';
	import ArrowLeftIcon from 'phosphor-svelte/lib/ArrowLeftIcon';
	import CaretDownIcon from 'phosphor-svelte/lib/CaretDownIcon';
	import ClipboardTextIcon from 'phosphor-svelte/lib/ClipboardTextIcon';
	import PlusIcon from 'phosphor-svelte/lib/PlusIcon';
	import type { ActionData, PageProps, SubmitFunction } from './$types';

	let { data, form }: Pick<PageProps, 'data' | 'form'> = $props();
	let submitting = $state(false);
	let addRevision = $state(0);
	const initialResult = untrack(() => form);
	let pasteDraft = $state(initialResult?.action === 'import' && 'paste' in initialResult ? initialResult.paste ?? '' : '');
	// Keep the dialing rules with unsaved input when a different form refreshes the page.
	const draftRegions = new SvelteMap<string, Region>();
	const rejectedFields = new SvelteMap<string, GuestValues>();
	const openPanels = new SvelteSet<string>();
	const draftKey = (formId: string) => `${data.invitation.id}:${formId}`;
	const dialingRegion = (formId: string, previous?: Region) =>
		draftRegions.get(draftKey(formId)) ?? previous ?? data.invitation.region;

	function keepRegion(formId: string, previous?: Region) {
		draftRegions.set(draftKey(formId), dialingRegion(formId, previous));
	}

	function keepRejectedFields(result: ActionData | undefined) {
		if (result?.action === 'add' && result.values) {
			draftRegions.set(draftKey('add'), result.inputRegion);
			rejectedFields.set(draftKey('add'), result.values);
		}
		if (result?.action === 'edit' && result.values) {
			draftRegions.set(draftKey(result.id), result.inputRegion);
			rejectedFields.set(draftKey(result.id), result.values);
		}
	}

	function setPanelOpen(id: string, open: boolean) {
		if (open) openPanels.add(id);
		else openPanels.delete(id);
	}

	function openRetryPanel(result: ActionData | undefined) {
		if (result?.action === 'add' && result.error) openPanels.add('add');
		if (result?.action === 'edit' && result.error) openPanels.add(result.id);
		if (result?.action === 'import' && (result.error || result.rejected)) openPanels.add('import');
	}

	keepRejectedFields(initialResult);
	openRetryPanel(initialResult);
	if (initialResult?.action === 'import' && initialResult.inputRegion) {
		draftRegions.set(draftKey('import'), initialResult.inputRegion);
	}

	const submit: SubmitFunction = ({ cancel, formData, formElement }) => {
		if (submitting) return cancel();
		const inputs = formElement.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
			'input:not([type="hidden"]):not([readonly]), textarea:not([readonly])'
		);
		// Read-only fields keep keyboard focus while their submitted values are in flight.
		for (const input of inputs) input.readOnly = true;
		submitting = true;
		return async ({ result, update }) => {
			try {
				// Native resets blank unchanged edit fields. Update only the submitted
				// draft so other forms keep what the host has already entered.
				await update({ reset: false });
				if (result.type === 'success' || result.type === 'failure') openRetryPanel(result.data);
				if (result.type === 'failure') keepRejectedFields(result.data);
				if (result.type !== 'success' || !result.data) return;
				switch (result.data.action) {
					case 'add':
						draftRegions.delete(draftKey('add'));
						rejectedFields.delete(draftKey('add'));
						addRevision++;
						break;
					case 'import':
						if (result.data.rejected) draftRegions.set(draftKey('import'), result.data.inputRegion);
						else draftRegions.delete(draftKey('import'));
						pasteDraft = result.data.paste;
						break;
					case 'edit':
					case 'remove':
						{
							const key = draftKey(String(formData.get('id')));
							draftRegions.delete(key);
							rejectedFields.delete(key);
							break;
						}
				}
			} finally {
				for (const input of inputs) input.readOnly = false;
				submitting = false;
			}
		};
	};

	const filters = [
		{ key: 'all', label: 'All guests' },
		{ key: 'replied', label: 'Replied' },
		{ key: 'not-replied', label: 'Not replied' }
	] as const;
	const addForm = $derived(form?.action === 'add' ? form : undefined);
	const importForm = $derived(form?.action === 'import' ? form : undefined);
	const editForm = $derived(form?.action === 'edit' ? form : undefined);
	const overview = $derived(`/dashboard/${data.invitation.id}`);
	const phoneExample = (region: Region) => region === 'US' ? '(415) 555-0123' : '+91 90000 00000';


	type GuestValues = {
		name?: string;
		email?: string | null;
		phone?: string | null;
		partySize?: number | string;
		group?: string | null;
	};

	function query(filter: typeof data.status, page = 1) {
		const params = new URLSearchParams();
		if (filter !== 'all') params.set('filter', filter);
		if (page > 1) params.set('page', String(page));
		return params.toString();
	}

	function listHref(filter: typeof data.status, page = 1) {
		const search = query(filter, page);
		return overview + '/guests' + (search ? `?${search}` : '');
	}

	function actionHref(action: string) {
		const search = query(data.status, data.page);
		return `?/${action}${search ? `&${search}` : ''}`;
	}
</script>

<svelte:head>
	<title>Guest list · {data.invitation.title} · DearGather</title>
</svelte:head>

{#snippet guestFields(region: Region, values: GuestValues = {})}
	<input type="hidden" name="region" value={region} />
	<label class="grid gap-1.5">
		<span class="ed-label">Guest name</span>
		<input class="ed-input w-full" name="name" type="text" required maxlength="100" value={values.name ?? ''} />
	</label>
	<label class="grid gap-1.5">
		<span class="ed-label">Email <span class="font-normal text-muted">(optional)</span></span>
		<input class="ed-input w-full" name="email" type="email" maxlength="254" value={values.email ?? ''} />
	</label>
	<label class="grid gap-1.5">
		<span class="ed-label">Phone <span class="font-normal text-muted">(optional)</span></span>
		<input class="ed-input w-full" name="phone" type="tel" maxlength="32" placeholder={phoneExample(region)} value={values.phone ?? ''} />
	</label>
	<label class="grid gap-1.5">
		<span class="ed-label">Party size</span>
		<input class="ed-input w-full" required name="partySize" type="number" min="1" max="21" value={values.partySize ?? 1} />
	</label>
	<label class="grid gap-1.5 sm:col-span-2">
		<span class="ed-label">Group <span class="font-normal text-muted">(optional)</span></span>
		<input class="ed-input w-full" name="group" type="text" maxlength="80" value={values.group ?? ''} />
	</label>
{/snippet}

<a href={overview} class="inline-flex items-center gap-1.5 text-sm text-muted no-underline hover:text-ink">
	<ArrowLeftIcon size={16} /> Invitation overview
</a>

<h1 class="mt-3 font-serif text-4xl font-normal">Guest list</h1>
<p class="mt-1 text-sm wrap-break-word text-muted">{data.invitation.title}</p>

{#if form?.message}
	<p class="mt-4 rounded-xl border border-ok/25 bg-ok/8 px-4 py-3 text-sm text-ok" role="status">{form.message}</p>
{/if}

<div class="mt-5 grid items-start gap-3 sm:grid-cols-2">
	<details class="group rounded-2xl border border-line bg-card" bind:open={() => openPanels.has('add'), (open) => setPanelOpen('add', open)}>
		<summary class="flex cursor-pointer list-none items-center gap-2 p-4 font-medium [&::-webkit-details-marker]:hidden">
			<PlusIcon size={18} /> Add a guest
			<CaretDownIcon size={16} class="ml-auto text-muted group-open:rotate-180" />
		</summary>
		<form method="POST" action={actionHref('add')} use:enhance={submit} oninput={() => keepRegion('add', addForm?.inputRegion)} class="grid gap-3 px-4 pb-4 sm:grid-cols-2">
			{#key addRevision}{@render guestFields(dialingRegion('add', addForm?.inputRegion), rejectedFields.get(draftKey('add')))}{/key}
			{#if addForm?.error}<p role="alert" class="text-sm text-danger sm:col-span-2">{addForm.error}</p>{/if}
			<div class="sm:col-span-2"><Button type="submit" disabled={submitting} variant="primary">Add guest</Button></div>
		</form>
	</details>

	<details class="group rounded-2xl border border-line bg-card" bind:open={() => openPanels.has('import'), (open) => setPanelOpen('import', open)}>
		<summary class="flex cursor-pointer list-none items-center gap-2 p-4 font-medium [&::-webkit-details-marker]:hidden">
			<ClipboardTextIcon size={18} /> Paste guest list
			<CaretDownIcon size={16} class="ml-auto text-muted group-open:rotate-180" />
		</summary>
		<form method="POST" action={actionHref('import')} use:enhance={submit} oninput={() => keepRegion('import', importForm?.inputRegion)} class="grid gap-3 px-4 pb-4">
			<input type="hidden" name="region" value={dialingRegion('import', importForm?.inputRegion)} />
			<label class="grid gap-1.5">
				<span class="ed-label">Guests to import</span>
				<span class="text-sm text-muted" id="paste-help">Put one guest on each line. Separate name, email and phone with commas or tabs. Quote names with commas and leave optional fields blank.</span>
				<textarea class="ed-input w-full" name="paste" rows="5" required aria-describedby="paste-help"
					placeholder={'Nyla\n"Vale, Orin",orin@example.com,' + phoneExample(dialingRegion('import', importForm?.inputRegion))}
					bind:value={pasteDraft}></textarea>
			</label>
			{#if importForm?.error}<p role="alert" class="text-sm text-danger">{importForm.error}</p>{/if}
			{#if importForm?.rejected}
				<div class="rounded-xl border border-line px-3 py-2 text-sm">
					<p class="font-medium">{importForm.rejected} {importForm.rejected === 1 ? 'line' : 'lines'} skipped</p>
					<ul class="mt-1 list-inside list-disc text-muted">
						{#each importForm.issues ?? [] as issue (issue.line)}
							<li>Line {issue.line}. {issue.reason}</li>
						{/each}
					</ul>
					{#if importForm.rejected > (importForm.issues?.length ?? 0)}
						<p class="mt-1 text-muted">Showing reasons for the first {importForm.issues?.length} skipped lines.</p>
					{/if}
				</div>
			{/if}
			<div><Button type="submit" disabled={submitting} variant="primary">Import guests</Button></div>
		</form>
	</details>
</div>

<div class="mt-6">
	<nav class="flex flex-wrap gap-1.5" aria-label="Guest reply status">
		{#each filters as { key, label } (key)}
			<Button href={listHref(key)} aria-current={data.status === key ? 'page' : undefined} variant={data.status === key ? 'primary' : 'secondary'} size="sm">
				{label} ({data.counts[key]})
			</Button>
		{/each}
	</nav>
	<p class="mt-3 text-sm text-muted">Replies are matched by phone number.</p>
</div>

{#if data.entries.length}
	<ul class="mt-3 divide-y divide-line rounded-2xl border border-line bg-card">
		{#each data.entries as guest (guest.id)}
			{@const failed = editForm?.id === guest.id ? editForm : undefined}
			<li class="px-4 py-3.5">
				<details class="group" bind:open={() => openPanels.has(guest.id), (open) => setPanelOpen(guest.id, open)}>
					<summary class="grid cursor-pointer list-none grid-cols-[minmax(0,1fr)_auto_auto] items-start gap-x-2 gap-y-0.5 [&::-webkit-details-marker]:hidden">
						<span class="font-medium wrap-break-word">{guest.name}</span>
						<Badge tone={guest.replied ? 'live' : 'neutral'}>{guest.replied ? 'Replied' : 'Not replied'}</Badge>
						<CaretDownIcon size={16} class="mt-1 text-muted group-open:rotate-180" />
						<span class="col-span-3 text-sm wrap-break-word text-muted">
							Party of {guest.partySize}{#if guest.group}{' · '}{guest.group}{/if}
						</span>
						{#if guest.email || guest.phone}
							<span class="col-span-3 text-sm wrap-break-word text-muted">
								{guest.email}{#if guest.email && guest.phone}{' · '}{/if}{guest.phone}
							</span>
						{/if}
					</summary>
					<form method="POST" action={actionHref('edit')} use:enhance={submit} oninput={() => keepRegion(guest.id, failed?.inputRegion)} class="mt-4 grid gap-3 sm:grid-cols-2">
						<input type="hidden" name="id" value={guest.id} />
						{@render guestFields(dialingRegion(guest.id, failed?.inputRegion), rejectedFields.get(draftKey(guest.id)) ?? guest)}
						{#if failed?.error}<p role="alert" class="text-sm text-danger sm:col-span-2">{failed.error}</p>{/if}
						<div class="sm:col-span-2"><Button type="submit" disabled={submitting} variant="primary">Save changes</Button></div>
					</form>
					<details class="mt-3 border-t border-line pt-2">
						<summary class="w-fit cursor-pointer text-sm text-danger">Remove guest</summary>
						<form method="POST" action={actionHref('remove')} use:enhance={submit} class="mt-2">
							<input type="hidden" name="id" value={guest.id} />
							<Button type="submit" disabled={submitting} variant="danger" size="sm">Confirm removal</Button>
						</form>
					</details>
				</details>
			</li>
		{/each}
	</ul>
{:else}
	<div class="mt-3 rounded-2xl border border-line bg-card p-5 text-sm text-muted">
		{#if data.counts.all === 0}
			Add guests one at a time or paste a list to get started.
		{:else if data.status === 'replied'}
			No guests have a matching reply yet.
		{:else}
			Every guest has a matching reply.
		{/if}
	</div>
{/if}

{#if data.pages > 1}
	<nav class="mt-4 flex flex-wrap items-center gap-2" aria-label="Guest list pages">
		{#if data.page > 1}<Button href={listHref(data.status, data.page - 1)} size="sm" rel="prev">Previous</Button>{/if}
		<span class="px-2 text-sm text-muted">Page {data.page} of {data.pages}</span>
		{#if data.page < data.pages}<Button href={listHref(data.status, data.page + 1)} size="sm" rel="next">Next</Button>{/if}
	</nav>
{/if}
