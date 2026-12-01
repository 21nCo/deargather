<script lang="ts">
	import './layout.css';
	import IconContext from 'phosphor-svelte/lib/IconContext';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();
</script>

<svelte:head>
	<!-- From the pinned DearGather brand version (scripts/brand.mjs). -->
	<link rel="icon" href="/favicon.ico" sizes="32x32" />
	<link rel="icon" href="/brand/favicon.svg" type="image/svg+xml" />
	<link rel="apple-touch-icon" href="/brand/apple-touch-icon.png" />
</svelte:head>

<!-- Icons are decorative: visible text or the control's aria-label names them. -->
<IconContext values={{ 'aria-hidden': 'true' }}>
	{@render children()}
</IconContext>
