<script lang="ts">
	import GuestList from './GuestList.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
</script>

{#key data.invitation.id}
	<GuestList {data} {form} />
{/key}
