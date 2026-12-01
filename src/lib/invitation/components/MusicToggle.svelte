<script lang="ts">
	import { ui } from '../i18n.ts';
	import type { Lang } from '../schema.ts';

	let {
		playing,
		lang,
		ontoggle,
		class: cls = ''
	}: { playing: boolean; lang: Lang; ontoggle: () => void; class?: string } = $props();
</script>

<button
	type="button"
	class="music {cls}"
	class:playing
	aria-pressed={playing}
	aria-label={playing ? ui('musicOn', lang) : ui('musicOff', lang)}
	title={playing ? ui('musicOn', lang) : ui('musicOff', lang)}
	onclick={ontoggle}
>
	<span class="bars" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
</button>

<style>
	.music {
		display: grid;
		place-items: center;
		width: 3rem;
		height: 3rem;
		border-radius: 999px;
		border: 1px solid var(--inv-line, currentColor);
		background: var(--inv-chip-bg, rgb(0 0 0 / 0.5));
		color: var(--inv-accent, currentColor);
		backdrop-filter: blur(8px);
		cursor: pointer;
		transition: transform 0.2s;
	}
	.music:active {
		transform: scale(0.94);
	}
	.bars {
		display: flex;
		align-items: flex-end;
		gap: 3px;
		height: 14px;
	}
	.bars i {
		display: block;
		width: 2px;
		height: 4px;
		background: currentColor;
		border-radius: 1px;
		transition: height 0.3s;
	}
	.playing .bars i {
		animation: eq 1s ease-in-out infinite;
	}
	.playing .bars i:nth-child(2) {
		animation-delay: -0.4s;
	}
	.playing .bars i:nth-child(3) {
		animation-delay: -0.7s;
	}
	.playing .bars i:nth-child(4) {
		animation-delay: -0.2s;
	}
	@keyframes eq {
		0%,
		100% {
			height: 4px;
		}
		50% {
			height: 14px;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.playing .bars i {
			animation: none;
			height: 10px;
		}
	}
</style>
