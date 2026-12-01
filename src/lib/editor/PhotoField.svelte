<script lang="ts">
	import type { Asset } from '../invitation/schema.ts';
	import { preparePhoto, uploadMedia, type UploadTracker } from './upload.ts';
	import Button from '../ui/Button.svelte';
	import UploadSimpleIcon from 'phosphor-svelte/lib/UploadSimpleIcon';
	import TrashIcon from 'phosphor-svelte/lib/TrashIcon';
	import CircleNotchIcon from 'phosphor-svelte/lib/CircleNotchIcon';
	import ImageIcon from 'phosphor-svelte/lib/ImageIcon';

	let {
		value = $bindable(),
		invitationId,
		tracker,
		label,
		hint = '',
		shape = 'portrait'
	}: {
		value: Asset | undefined;
		invitationId: string;
		tracker: UploadTracker;
		label: string;
		hint?: string;
		shape?: 'portrait' | 'landscape';
	} = $props();

	const id = $props.id();
	let busy = $state(false);
	let error = $state('');
	let input = $state<HTMLInputElement>();
	// A result that arrives after this field is gone (person removed, editor closed) is dropped,
	// so it can never land on whatever replaced it.
	let alive = true;
	$effect(() => () => {
		alive = false;
	});

	async function onPick(e: Event & { currentTarget: HTMLInputElement }) {
		const file = e.currentTarget.files?.[0];
		e.currentTarget.value = '';
		if (!file) return;
		busy = true;
		error = '';
		try {
			const { src } = await tracker.track(
				(async () => uploadMedia(invitationId, await preparePhoto(file), 'image', tracker.signal))()
			);
			// A new photo needs its own description.
			if (alive) value = { src };
		} catch (err) {
			if (alive && (err as Error).name !== 'AbortError') error = (err as Error).message;
		} finally {
			if (alive) busy = false;
		}
	}
</script>

<div class="grid gap-2">
	<span class="ed-label" id="{id}-label">{label}</span>
	<div class="flex items-center gap-4">
		<div
			class="grid shrink-0 place-items-center overflow-hidden rounded-xl border border-line bg-paper text-muted {shape === 'portrait' ? 'h-28 w-21' : 'h-21 w-32'}"
		>
			{#if value?.src}
				<img src={value.src} alt="" class="h-full w-full object-cover" />
			{:else}
				<ImageIcon size={24} weight="light" />
			{/if}
		</div>
		<div class="flex flex-wrap gap-2">
			<!-- The button opens the picker; the input itself stays out of the tab order. -->
			<input bind:this={input} type="file" accept="image/*" class="sr-only" tabindex="-1" aria-hidden="true" onchange={onPick} />
			<Button size="sm" icon={busy ? CircleNotchIcon : UploadSimpleIcon} disabled={busy} aria-label="{busy ? 'Uploading' : value?.src ? 'Replace' : 'Upload'} {label}" onclick={() => input?.click()}>
				{busy ? 'Uploading…' : value?.src ? 'Replace' : 'Upload'}
			</Button>
			{#if value?.src}
				<Button size="sm" variant="ghost" icon={TrashIcon} disabled={busy} aria-label="Remove {label}" onclick={() => (value = undefined)}>Remove</Button>
			{/if}
		</div>
	</div>
	{#if value?.src}
		<label class="grid gap-1.5">
			<span class="ed-hint">Description for screen readers (optional)</span>
			<input class="ed-input" maxlength="300" value={value.alt ?? ''} oninput={(e) => value && (value.alt = e.currentTarget.value || undefined)} />
		</label>
	{/if}
	{#if error}<p class="text-sm text-danger" role="alert">{error}</p>{:else if hint}<p class="ed-hint">{hint}</p>{/if}
</div>
