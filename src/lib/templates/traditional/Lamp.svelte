<script lang="ts">
	/** A brass diya with a flame that flickers (the flame stays still when motion is off). */
	let { class: cls = '' }: { class?: string } = $props();
</script>

<svg class="lamp {cls}" viewBox="0 0 80 80" aria-hidden="true">
	<g class="flame">
		<path d="M40 10 C47 22 48 32 40 38 C32 32 33 22 40 10Z" fill="var(--tr-flame)" />
		<path d="M40 20 C44 27 44 32 40 35 C36 32 36 27 40 20Z" fill="var(--tr-flame-core)" />
	</g>
	<path d="M10 44 C14 60 26 66 40 66 C54 66 66 60 70 44 C58 48 22 48 10 44Z" fill="var(--tr-gold)" />
	<path d="M10 44 C22 48 58 48 70 44 C66 40 56 39 40 39 C24 39 14 40 10 44Z" fill="var(--tr-gold-2)" />
	<path d="M30 66 L28 74 L52 74 L50 66Z" fill="var(--tr-gold)" />
</svg>

<style>
	.flame {
		transform-origin: 40px 38px;
		animation: flicker 2.4s ease-in-out infinite;
	}
	@keyframes flicker {
		0%, 100% { transform: scale(1, 1) rotate(0deg); }
		25% { transform: scale(0.95, 1.05) rotate(-2deg); }
		50% { transform: scale(1.04, 0.96) rotate(1.5deg); }
		75% { transform: scale(0.97, 1.03) rotate(-1deg); }
	}
	@media (prefers-reduced-motion: reduce) {
		.flame { animation: none; }
	}
	:global([data-motion='none']) .flame {
		animation: none;
	}
</style>
