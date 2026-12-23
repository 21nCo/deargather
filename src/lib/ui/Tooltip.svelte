<script lang="ts">
	import type { Snippet } from 'svelte';

	/**
	 * Shows `text` under a control on hover and keyboard focus; Escape hides it. The control must be focusable and
	 * carry the same text as its accessible name, so the bubble itself is hidden from screen readers.
	 */
	let { text, children }: { text: string; children: Snippet } = $props();
	let dismissed = $state(false);
	const reset = () => (dismissed = false);
</script>

<svelte:window onkeydown={(e) => e.key === 'Escape' && (dismissed = true)} />

<span class="group/tooltip relative inline-grid shrink-0" role="presentation" onpointerenter={reset} onfocusin={reset}>
	{@render children()}
	<span
		aria-hidden="true"
		class="pointer-events-none invisible absolute top-full left-0 z-40 mt-1 rounded-lg bg-ink px-2 py-1 font-sans text-xs whitespace-nowrap text-paper opacity-0 transition {dismissed
			? ''
			: 'group-hover/tooltip:visible group-hover/tooltip:opacity-100 group-hover/tooltip:delay-300 group-has-focus-visible/tooltip:visible group-has-focus-visible/tooltip:opacity-100'}"
	>
		{text}
	</span>
</span>
