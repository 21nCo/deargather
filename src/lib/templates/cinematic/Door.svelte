<script lang="ts">
	let { side }: { side: 'left' | 'right' } = $props();
	const id = $derived(`cin-door-${side}`);
</script>

<!-- Carved door panel: arch with jali lattice, lower panels and studs. Mirrored for the right door. -->
<svg
	class="art"
	viewBox="0 0 200 560"
	preserveAspectRatio="xMidYMid meet"
	aria-hidden="true"
	style:transform={side === 'right' ? 'scaleX(-1)' : undefined}
>
	<defs>
		<pattern id="{id}-jali" width="14" height="14" patternUnits="userSpaceOnUse">
			<path d="M7 0 L14 7 L7 14 L0 7Z" fill="none" stroke="var(--cin-gate-gold, var(--cin-gold))" stroke-width="0.55" opacity="0.75" />
			<circle cx="7" cy="7" r="1.6" fill="none" stroke="var(--cin-gate-gold, var(--cin-gold))" stroke-width="0.45" opacity="0.8" />
		</pattern>
		<linearGradient id="{id}-sheen" x1="0" x2="1">
			<stop offset="0" stop-color="var(--cin-gate-gold-2, var(--cin-gold-2))" stop-opacity="0.0" />
			<stop offset="0.5" stop-color="var(--cin-gate-gold-2, var(--cin-gold-2))" style="stop-opacity: var(--cin-door-sheen, 0.18)" />
			<stop offset="1" stop-color="var(--cin-gate-gold-2, var(--cin-gold-2))" stop-opacity="0.0" />
		</linearGradient>
		<clipPath id="{id}-arch">
			<path d="M34 250 V120 Q34 52 100 34 Q166 52 166 120 V250Z" />
		</clipPath>
	</defs>

	<!-- outer frames -->
	<rect x="12" y="14" width="176" height="532" rx="3" fill="none" stroke="var(--cin-gate-gold, var(--cin-gold))" stroke-width="1" opacity="0.65" />
	<rect x="20" y="22" width="160" height="516" rx="2" fill="none" stroke="var(--cin-gate-gold, var(--cin-gold))" stroke-width="0.5" opacity="0.4" />

	<!-- arch with lattice -->
	<g clip-path="url(#{id}-arch)">
		<rect x="0" y="0" width="200" height="260" fill="url(#{id}-jali)" />
		<rect x="0" y="0" width="200" height="260" fill="url(#{id}-sheen)" />
	</g>
	<path d="M34 250 V120 Q34 52 100 34 Q166 52 166 120 V250Z" fill="none" stroke="var(--cin-gate-gold, var(--cin-gold))" stroke-width="1.4" />
	<path d="M42 250 V124 Q42 62 100 44 Q158 62 158 124 V250" fill="none" stroke="var(--cin-gate-gold, var(--cin-gold))" stroke-width="0.6" opacity="0.6" />
	<!-- finial -->
	<path d="M100 20 q6 8 0 16 q-6 -8 0 -16Z" fill="var(--cin-gate-gold, var(--cin-gold))" opacity="0.85" />

	<!-- lower panels -->
	<rect x="34" y="272" width="132" height="118" rx="2" fill="none" stroke="var(--cin-gate-gold, var(--cin-gold))" stroke-width="1" />
	<rect x="42" y="280" width="116" height="102" rx="1" fill="none" stroke="var(--cin-gate-gold, var(--cin-gold))" stroke-width="0.5" opacity="0.55" />
	<path d="M100 300 L130 331 L100 362 L70 331Z" fill="none" stroke="var(--cin-gate-gold, var(--cin-gold))" stroke-width="0.8" opacity="0.8" />
	<circle cx="100" cy="331" r="7" fill="none" stroke="var(--cin-gate-gold, var(--cin-gold))" stroke-width="0.8" />
	<rect x="34" y="408" width="132" height="118" rx="2" fill="none" stroke="var(--cin-gate-gold, var(--cin-gold))" stroke-width="1" />
	<rect x="42" y="416" width="116" height="102" rx="1" fill="none" stroke="var(--cin-gate-gold, var(--cin-gold))" stroke-width="0.5" opacity="0.55" />
	<path d="M100 436 L130 467 L100 498 L70 467Z" fill="none" stroke="var(--cin-gate-gold, var(--cin-gold))" stroke-width="0.8" opacity="0.8" />
	<circle cx="100" cy="467" r="7" fill="none" stroke="var(--cin-gate-gold, var(--cin-gold))" stroke-width="0.8" />

	<!-- studs -->
	{#each [272, 331, 390, 408, 467, 526] as y (y)}
		<circle cx="26" cy={y} r="2.3" fill="var(--cin-gate-gold, var(--cin-gold))" opacity="0.8" />
		<circle cx="174" cy={y} r="2.3" fill="var(--cin-gate-gold, var(--cin-gold))" opacity="0.8" />
	{/each}

	<!-- door pull ring near the meeting edge -->
	<circle cx="184" cy="300" r="10" fill="none" stroke="var(--cin-gate-gold-2, var(--cin-gold-2))" stroke-width="1.6" />
	<circle cx="184" cy="288" r="3" fill="var(--cin-gate-gold-2, var(--cin-gold-2))" />
</svg>

<style>
	.art {
		position: absolute;
		inset: 3% 6%;
		width: 88%;
		height: 94%;
	}
</style>
