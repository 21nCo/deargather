<script lang="ts">
	/**
	 * A corner arrangement of leaves, buds and blossoms. Drawn for the top-left corner;
	 * `flip` mirrors it for the other corners.
	 */
	let { class: cls = '', flip = '' }: { class?: string; flip?: '' | 'x' | 'y' | 'xy' } = $props();
	const transform = $derived(
		flip === 'x' ? 'scale(-1,1)' : flip === 'y' ? 'scale(1,-1)' : flip === 'xy' ? 'scale(-1,-1)' : undefined
	);
	const leaf = 'M0 0 C8 -10 26 -12 40 -4 C26 6 10 8 0 0Z';
	const leaves: [number, number, number, number][] = [
		// x, y, rotate, scale
		[18, 70, -60, 1.1],
		[40, 120, -80, 0.9],
		[70, 26, -10, 1],
		[120, 40, 10, 0.85],
		[30, 30, -40, 0.8],
		[150, 18, -5, 0.7],
		[16, 150, -95, 0.75]
	];
	const blossoms: [number, number, number, 1 | 2][] = [
		// x, y, size, tone
		[46, 46, 54, 1],
		[96, 30, 34, 2],
		[30, 100, 36, 2],
		[132, 64, 22, 1],
		[64, 136, 24, 1]
	];
	const buds: [number, number][] = [
		[160, 40],
		[44, 168],
		[110, 96]
	];
</script>

<svg class={cls} viewBox="0 0 200 200" aria-hidden="true" style:transform>
	<g fill="none" stroke="var(--fl-leaf)" stroke-width="1.4" stroke-linecap="round">
		<path d="M4 4 C40 30 90 40 170 30" />
		<path d="M4 4 C30 40 40 90 34 176" />
		<path d="M30 30 C70 70 100 90 116 100" />
	</g>
	<g fill="var(--fl-leaf)" stroke="var(--fl-leaf-line)" stroke-width="0.8">
		{#each leaves as [x, y, r, s], i (i)}
			<path d={leaf} transform="translate({x} {y}) rotate({r}) scale({s})" opacity={i % 2 ? 0.75 : 0.95} />
		{/each}
	</g>
	{#each buds as [x, y], i (i)}
		<g transform="translate({x} {y})">
			<ellipse rx="5" ry="8" fill="var(--fl-petal-2)" stroke="var(--fl-petal-line)" stroke-width="0.8" />
			<path d="M-5 3 C-3 9 3 9 5 3" fill="var(--fl-leaf)" />
		</g>
	{/each}
	{#each blossoms as [x, y, size, tone], i (i)}
		{@const petals = i % 2 ? 6 : 5}
		<g transform="translate({x} {y}) scale({size / 100}) rotate({i * 23})">
			<g fill={tone === 1 ? 'var(--fl-petal)' : 'var(--fl-petal-2)'} stroke="var(--fl-petal-line)" stroke-width="1.4">
				{#each Array(petals) as _, k (k)}
					<path d="M0 -4 C-16 -14 -15 -40 0 -46 C15 -40 16 -14 0 -4Z" transform="rotate({(360 / petals) * k})" />
				{/each}
			</g>
			<circle r="8" fill="var(--fl-heart)" />
		</g>
	{/each}
</svg>
