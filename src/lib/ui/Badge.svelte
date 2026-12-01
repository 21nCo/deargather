<script lang="ts">
	import type { Snippet } from 'svelte';

	let { tone = 'neutral', children }: { tone?: 'live' | 'draft' | 'neutral' | 'warning'; children: Snippet } = $props();
	const tones = {
		live: 'bg-ok/12 text-ok',
		draft: 'bg-line/60 text-muted',
		neutral: 'bg-line/60 text-ink',
		warning: 'bg-accent/15 text-accent'
	};
</script>

<span class="inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 font-sans text-xs font-medium {tones[tone]}">
	{#if tone === 'live' || tone === 'draft'}<span class="size-1.5 rounded-full bg-current" aria-hidden="true"></span>{/if}
	{@render children()}
</span>
