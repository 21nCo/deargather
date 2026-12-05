<script lang="ts">
	import Door from './Door.svelte';
	import { ui } from '#lib/invitation/i18n.ts';
	import { OpeningGate } from '../shared/gate.svelte.ts';
	import type { Lang } from '#lib/invitation/schema.ts';

	let {
		lang,
		monogram,
		ring,
		invocation,
		line,
		onopen
	}: {
		lang: Lang;
		monogram: string;
		ring: string;
		invocation: string;
		line: string;
		onopen: () => void;
	} = $props();

	const gate = new OpeningGate(() => onopen(), 2300);
	let ctaEl = $state<HTMLButtonElement>();

	// Start keyboard focus on the main call to action.
	$effect(() => {
		ctaEl?.focus({ preventScroll: true });
	});
</script>

<noscript><style>.cin-gate { display: none !important; }</style></noscript>

{#if gate.stage !== 'gone'}
	<div class="cin-gate" class:opening={gate.stage === 'opening'} bind:this={gate.el} role="dialog" aria-modal="true" tabindex="-1" onkeydown={gate.trapTab} aria-label={ui('openInvitation', lang)}>
		<div class="door left"><Door side="left" /></div>
		<div class="door right"><Door side="right" /></div>
		<div class="bloom" aria-hidden="true"></div>

		<div class="ui">
			{#if invocation}<p class="invocation">{invocation}</p>{/if}

			<button type="button" class="medallion" onclick={gate.open} aria-label={ui('openInvitation', lang)}>
				<svg viewBox="0 0 200 200" aria-hidden="true">
					<defs>
						<path id="cin-ring" d="M100 100 m-78 0 a78 78 0 1 1 156 0 a78 78 0 1 1 -156 0" />
					</defs>
					<circle cx="100" cy="100" r="96" fill="var(--cin-gate-disc, var(--cin-bg))" stroke="var(--cin-gate-gold, var(--cin-gold))" stroke-width="1.2" />
					<circle cx="100" cy="100" r="64" fill="none" stroke="var(--cin-gate-gold, var(--cin-gold))" stroke-width="0.6" opacity="0.7" />
					<g class="ring">
						<text font-size="10.5" letter-spacing="3.2" fill="var(--cin-gate-gold, var(--cin-gold))">
							<textPath href="#cin-ring" textLength="486">{ring}</textPath>
						</text>
					</g>
				</svg>
				<span class="mono">{monogram}</span>
			</button>

			{#if line}<p class="line">{line}</p>{/if}
			<button type="button" class="cta" bind:this={ctaEl} onclick={gate.open}>{ui('openInvitation', lang)}</button>
		</div>
	</div>
{/if}

<style>
	.cin-gate {
		position: fixed;
		inset: 0;
		z-index: 60;
		display: grid;
		place-items: center;
		perspective: 1800px;
		overflow: hidden;
		background: var(--cin-gate-bg, #050403);
	}
	.door {
		position: absolute;
		top: 0;
		bottom: 0;
		width: 50%;
		background:
			radial-gradient(120% 70% at 50% 40%, rgb(255 210 140 / 0.06), transparent 60%),
			linear-gradient(180deg, var(--cin-door-top, #2a1610) 0%, var(--cin-door-mid, #1b0d09) 55%, var(--cin-door-bottom, #120806) 100%);
		box-shadow: inset 0 0 80px var(--cin-door-shadow, rgb(0 0 0 / 0.65));
		transition: transform 2s cubic-bezier(0.66, 0, 0.2, 1);
		backface-visibility: hidden;
		will-change: transform;
	}
	.door.left {
		left: 0;
		transform-origin: left center;
		border-right: 1px solid var(--cin-gate-edge, rgb(214 178 110 / 0.35));
	}
	.door.right {
		right: 0;
		transform-origin: right center;
		border-left: 1px solid var(--cin-gate-edge, rgb(214 178 110 / 0.35));
	}
	.opening .door.left {
		transform: rotateY(-98deg);
	}
	.opening .door.right {
		transform: rotateY(98deg);
	}
	.bloom {
		position: absolute;
		inset: -20%;
		background: radial-gradient(closest-side, rgb(255 226 170 / 0.9), rgb(255 190 110 / 0.25) 45%, transparent 75%);
		opacity: 0;
		pointer-events: none;
	}
	.opening .bloom {
		animation: bloom 2.2s ease-out forwards;
	}
	.opening {
		animation: fade-gate 0.6s ease 1.7s forwards;
	}
	@keyframes bloom {
		0% {
			opacity: 0;
			transform: scaleX(0.05);
		}
		35% {
			opacity: 1;
		}
		100% {
			opacity: 0;
			transform: scaleX(1.4);
		}
	}
	@keyframes fade-gate {
		to {
			opacity: 0;
		}
	}

	.ui {
		position: relative;
		z-index: 2;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 1.4rem;
		padding: 2rem 1.5rem;
		max-width: 26rem;
		text-align: center;
		transition:
			opacity 0.5s ease,
			transform 0.6s ease;
	}
	.opening .ui {
		opacity: 0;
		transform: scale(1.06);
	}
	.invocation {
		font-family: var(--cin-body);
		color: var(--cin-gate-gold-2, var(--cin-gold-2));
		font-size: 0.95rem;
		letter-spacing: 0.06em;
		text-shadow: 0 2px 12px rgb(0 0 0 / 0.8);
	}
	.medallion {
		position: relative;
		width: min(58vw, 15rem);
		aspect-ratio: 1;
		border: 0;
		padding: 0;
		background: none;
		cursor: pointer;
		border-radius: 999px;
		filter: drop-shadow(0 20px 40px rgb(0 0 0 / 0.7)) drop-shadow(0 0 30px rgb(214 178 110 / 0.18));
		transition: transform 0.4s ease;
	}
	.medallion:hover {
		transform: scale(1.03);
	}
	.medallion svg {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
	}
	.ring {
		transform-origin: 100px 100px;
		animation: spin 60s linear infinite;
		font-family: var(--cin-display);
	}
	@keyframes spin {
		to {
			transform: rotate(360deg);
		}
	}
	.mono {
		position: absolute;
		inset: 0;
		display: grid;
		place-items: center;
		font-family: var(--cin-display);
		font-size: clamp(1.5rem, 7vw, 2.1rem);
		letter-spacing: 0.08em;
		color: var(--cin-gate-gold-2, var(--cin-gold-2));
	}
	.line {
		font-family: var(--cin-body);
		font-style: italic;
		font-size: 1.1rem;
		line-height: 1.5;
		color: var(--cin-gate-ink, var(--cin-ink));
		text-shadow: 0 2px 14px rgb(0 0 0 / 0.9);
	}
	.cta {
		font-family: var(--cin-display);
		font-size: 0.78rem;
		letter-spacing: 0.32em;
		text-transform: uppercase;
		padding: 0.95rem 1.8rem;
		color: var(--cin-gate-on-gold, var(--cin-on-gold));
		background: linear-gradient(135deg, var(--cin-gate-gold-2, var(--cin-gold-2)), var(--cin-gate-gold, var(--cin-gold)));
		border: 0;
		border-radius: var(--inv-button-radius, 999px);
		cursor: pointer;
		box-shadow: 0 10px 30px rgb(214 178 110 / 0.25);
		animation: pulse 2.6s ease-in-out infinite;
	}
	@keyframes pulse {
		50% {
			box-shadow: 0 10px 44px rgb(214 178 110 / 0.5);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.door,
		.ui {
			transition: opacity 0.4s ease;
		}
		.opening .door.left,
		.opening .door.right {
			transform: none;
			opacity: 0;
		}
		.ring,
		.cta {
			animation: none;
		}
		.opening .bloom {
			animation: none;
		}
		.opening {
			animation: fade-gate 0.4s ease forwards;
		}
	}
	:global([data-motion='none']) .door,
	:global([data-motion='none']) .ui {
		transition: opacity 0.4s ease;
	}
	:global([data-motion='none']) .ring,
	:global([data-motion='none']) .cta,
	:global([data-motion='none']) .opening .bloom {
		animation: none;
	}
	:global([data-motion='none']) .opening .door {
		transform: none;
		opacity: 0;
	}
</style>
