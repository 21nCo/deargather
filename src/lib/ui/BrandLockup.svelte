<script lang="ts">
	// The DearGather lockup (the arch and the wordmark) from the pinned brand version, copied into static/brand/ by
	// scripts/brand.mjs. The dark-background version follows prefers-color-scheme, as the host pages' colours do.
	let { height = 20 }: { height?: number } = $props();
	// The v1 lockup's aspect ratio (its viewBox is 9350.14 x 952), so the image reserves its space before it loads.
	const ASPECT = 9.822;
</script>

<picture>
	<source srcset="/brand/lockup-dark.svg" media="(prefers-color-scheme: dark)" />
	<img src="/brand/lockup-light.svg" alt="DearGather" width={Math.round(height * ASPECT)} {height} class="block" style:height="{height}px" style:width="auto" />
</picture>
