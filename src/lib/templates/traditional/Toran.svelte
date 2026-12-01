<script lang="ts">
	/** A thoranam: mango leaves and marigolds strung across the top of a doorway. */
	let { class: cls = '', count = 13 }: { class?: string; count?: number } = $props();
	const step = $derived(400 / count);
</script>

<svg class={cls} viewBox="0 0 400 70" preserveAspectRatio="none" aria-hidden="true">
	<path d="M0 6 Q200 22 400 6" fill="none" stroke="var(--tr-gold)" stroke-width="2" />
	{#each Array(count) as _, i (i)}
		{@const x = step * i + step / 2}
		{@const y = 6 + 16 * (1 - ((x - 200) / 200) ** 2) * 0.85}
		<g transform="translate({x} {y})">
			<path d="M0 0 C-7 14 -6 34 0 46 C6 34 7 14 0 0Z" fill={i % 2 ? 'var(--tr-leaf)' : 'var(--tr-leaf-2)'} />
			<path d="M0 2 L0 42" stroke="var(--tr-leaf-vein)" stroke-width="0.8" />
		</g>
		{#if i < count - 1}
			{@const mx = x + step / 2}
			{@const my = 6 + 16 * (1 - ((mx - 200) / 200) ** 2) * 0.85}
			<circle cx={mx} cy={my + 6} r="5.5" fill="var(--tr-marigold)" stroke="var(--tr-marigold-2)" stroke-width="1.5" stroke-dasharray="2 1.5" />
		{/if}
	{/each}
</svg>
