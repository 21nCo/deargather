<script lang="ts">
	/** One five-petal flower; colours come from the template's --fl-* palette. */
	let { class: cls = '', petals = 5, tone = 1 }: { class?: string; petals?: number; tone?: 1 | 2 } = $props();
	const angles = $derived(Array.from({ length: petals }, (_, i) => (360 / petals) * i));
</script>

<svg class={cls} viewBox="-50 -50 100 100" aria-hidden="true">
	<g fill={tone === 1 ? 'var(--fl-petal)' : 'var(--fl-petal-2)'} stroke="var(--fl-petal-line)" stroke-width="1.2">
		{#each angles as a (a)}
			<path d="M0 -4 C-16 -14 -15 -40 0 -46 C15 -40 16 -14 0 -4Z" transform="rotate({a})" />
		{/each}
	</g>
	<g fill="none" stroke="var(--fl-petal-line)" stroke-width="0.9" opacity="0.7">
		{#each angles as a (a)}
			<path d="M0 -8 L0 -30" transform="rotate({a})" />
		{/each}
	</g>
	<circle r="8" fill="var(--fl-heart)" />
	<g fill="var(--fl-heart-2)">
		{#each [0, 72, 144, 216, 288] as a (a)}<circle cx="0" cy="-4" r="1.6" transform="rotate({a})" />{/each}
	</g>
</svg>
