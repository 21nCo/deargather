<script lang="ts">
	import { page } from '$app/state';
	import HostShell from '#lib/ui/HostShell.svelte';
	import type { LayoutProps } from './$types';

	let { data, children }: LayoutProps = $props();
	// The editor uses the full width for the form and the live preview.
	const wide = $derived(page.route.id === '/dashboard/[id]/edit');
</script>

<svelte:head>
	<meta name="robots" content="noindex" />
</svelte:head>

<HostShell email={data.email} {wide}>
	{@render children()}
</HostShell>
