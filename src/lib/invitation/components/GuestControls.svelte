<script lang="ts">
	import type { Lang } from '../schema.ts';
	import LanguageSwitch from './LanguageSwitch.svelte';
	import MusicToggle from './MusicToggle.svelte';

	let {
		lang,
		languages,
		music,
		locked
	}: {
		lang: Lang;
		languages: Lang[];
		music?: { playing: boolean; toggle: () => void };
		locked: boolean;
	} = $props();
</script>

{#if languages.length > 1 || music}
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

<style>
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
</style>
