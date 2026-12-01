<script module lang="ts">
	export function focusOpeningHeading(heading?: HTMLElement) {
		if (!heading) return;
		if (window.matchMedia('(max-width: 40rem)').matches) {
			const { top, bottom } = heading.getBoundingClientRect();
			if (top < 0 || bottom > window.innerHeight) heading.scrollIntoView({ block: 'nearest', behavior: 'instant' });
		}
		heading.focus({ preventScroll: true });
	}
</script>

<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { Lang } from '../schema.ts';
	import LanguageSwitch from './LanguageSwitch.svelte';
	import MusicToggle from './MusicToggle.svelte';

	let {
		lang,
		languages,
		music,
		locked,
		children
	}: {
		lang: Lang;
		languages: Lang[];
		music?: { playing: boolean; toggle: () => void };
		locked: boolean;
		children: Snippet;
	} = $props();

	const hasControls = $derived(languages.length > 1 || music !== undefined);
</script>

<div class="opening" class:with-controls={hasControls}>
	{#if hasControls}
		<div class="controls" inert={locked}>
			{#if languages.length > 1}
				<div class="language">
					<LanguageSwitch {lang} available={languages} />
				</div>
			{/if}
			{#if music}
				<div class="playback">
					<MusicToggle playing={music.playing} {lang} ontoggle={music.toggle} />
				</div>
			{/if}
		</div>
	{/if}
	{@render children()}
</div>

<style>
	.opening,
	.controls {
		display: contents;
	}
	.language,
	.playback {
		position: fixed;
		z-index: 45;
	}
	.language {
		top: max(0.9rem, env(safe-area-inset-top));
		right: 0.9rem;
		max-inline-size: calc(100% - 1.8rem);
	}
	.playback {
		bottom: max(1rem, env(safe-area-inset-bottom));
		right: 1rem;
	}
	@media (max-width: 40rem) {
		.opening.with-controls {
			display: grid;
			grid-template-rows: auto minmax(min-content, 1fr);
			grid-template-columns: minmax(0, 1fr);
			min-block-size: var(--guest-opening-min-height, 100svh);
			--guest-hero-height: auto;
			--guest-hero-min-height: min-content;
			--guest-hero-top-padding: 2rem;
			--guest-hero-copy-bottom: clamp(2rem, 10svh, 5rem);
		}
		.controls {
			display: flex;
			align-items: flex-start;
			justify-content: flex-end;
			gap: 0.75rem;
			padding: max(0.75rem, env(safe-area-inset-top)) max(0.9rem, env(safe-area-inset-right)) 0.75rem
				max(0.9rem, env(safe-area-inset-left));
		}
		.language,
		.playback {
			position: static;
			z-index: auto;
		}
		.language {
			min-inline-size: 0;
			max-inline-size: 100%;
		}
		.playback {
			flex: none;
		}
	}
	@media (max-width: 40rem) and (max-height: 42rem) {
		.opening.with-controls {
			--guest-hero-portrait-width: clamp(4rem, 12svh, 8rem);
			--guest-hero-detail-gap: 0.75rem;
			--guest-hero-traditional-top: 3.5rem;
			--guest-hero-traditional-bottom: 2rem;
		}
	}
</style>
