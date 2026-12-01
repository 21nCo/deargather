<script lang="ts">
	import MapPinIcon from 'phosphor-svelte/lib/MapPinIcon';
	import { ui } from '../i18n.ts';
	import type { Lang } from '../schema.ts';
	import { venueMapLinks } from '../venue.ts';

	let {
		name,
		address,
		mapsUrl,
		lang,
		class: cls = ''
	}: { name: string; address: string; mapsUrl?: string; lang: Lang; class?: string } = $props();
</script>

{#if mapsUrl}
	<a class={cls} href={mapsUrl} target="_blank" rel="noopener noreferrer"><MapPinIcon size={15} />{ui('directions', lang)}</a>
{:else if address.trim()}
	{@const maps = venueMapLinks(name, address)}
	<details>
		<summary class={cls}><MapPinIcon size={15} />{ui('directions', lang)}</summary>
		<ul>
			{#if maps.google}
				<li><a href={maps.google} target="_blank" rel="noopener noreferrer">Google Maps</a></li>
			{/if}
			<li><a href={maps.apple} target="_blank" rel="noopener noreferrer">Apple Maps</a></li>
		</ul>
	</details>
{/if}

<style>
	summary {
		list-style: none;
	}
	summary::-webkit-details-marker {
		display: none;
	}
	ul {
		display: grid;
		min-width: max-content;
		margin: 0.35rem 0 0;
		padding: 0.35rem;
		list-style: none;
		border: 1px solid var(--inv-line);
		border-radius: var(--inv-card-radius, 0.75rem);
		background: var(--inv-menu-bg);
	}
	li a {
		display: flex;
		align-items: center;
		min-height: 44px;
		padding: 0 0.65rem;
		border-radius: var(--inv-card-radius, 0.5rem);
		color: var(--inv-ink);
		font-size: 0.9rem;
	}
	li a:is(:hover, :focus-visible) {
		background: var(--inv-hover);
		outline: 1px solid var(--inv-accent);
	}
</style>
