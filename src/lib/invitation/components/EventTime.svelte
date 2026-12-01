<script lang="ts">
	import { onMount } from 'svelte';
	import { locale, ui } from '../i18n.ts';
	import { eventTimeLabels } from '../time.ts';
	import type { InvitationEvent, Lang, Region } from '../schema.ts';

	let { event, venueZone, lang, region }: {
		event: InvitationEvent;
		venueZone: string;
		lang: Lang;
		region: Region;
	} = $props();

	let guestZone = $state<string>();
	onMount(() => {
		guestZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
	});

	const labels = $derived(eventTimeLabels(event, venueZone, locale(lang, region), guestZone));
</script>

{labels.venueTime}{#if labels.guestTime}
	<span class="local-time">{labels.guestTime} {ui('yourTime', lang)}</span>
{/if}

<style>
	.local-time {
		display: block;
		color: var(--inv-muted, currentColor);
		font-size: 0.9em;
	}
</style>
