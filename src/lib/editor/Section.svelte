<script lang="ts">
	import type { Snippet } from 'svelte';
	import CaretDownIcon from 'phosphor-svelte/lib/CaretDownIcon';
	import type { IconType } from '../ui/icon.ts';

	let {
		title,
		description = '',
		icon: Icon,
		open = false,
		children,
		count
	}: { title: string; description?: string; icon?: IconType; open?: boolean; children: Snippet; count?: number } = $props();
</script>

<details class="group rounded-2xl border border-line bg-card" {open}>
	<summary class="flex cursor-pointer list-none items-center gap-3 px-4 py-3.5 select-none sm:px-5">
		{#if Icon}
			<span class="grid size-9 shrink-0 place-items-center rounded-full bg-accent/12 text-accent"><Icon size={18} /></span>
		{/if}
		<span class="grid min-w-0 flex-1">
			<span class="flex items-center gap-2 font-serif text-xl">
				{title}
				{#if count != null && count > 0}<span class="rounded-full bg-line/60 px-2 font-sans text-xs text-muted">{count}</span>{/if}
			</span>
			{#if description}<span class="truncate text-xs text-muted">{description}</span>{/if}
		</span>
		<CaretDownIcon size={18} class="shrink-0 text-muted transition group-open:rotate-180" />
	</summary>
	<div class="grid gap-5 border-t border-line px-4 py-5 sm:px-5">
		{@render children()}
	</div>
</details>
