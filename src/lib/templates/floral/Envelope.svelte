<script lang="ts">
	import Blossom from './Blossom.svelte';
	import { ui } from '#lib/invitation/i18n.ts';
	import { OpeningGate } from '../shared/gate.svelte.ts';
	import type { Lang } from '#lib/invitation/schema.ts';

	let {
		lang,
		monogram,
		names,
		invocation,
		line,
		onopen
	}: {
		lang: Lang;
		monogram: string;
		names: string;
		invocation: string;
		line: string;
		onopen: () => void;
	} = $props();

	const gate = new OpeningGate(() => onopen(), 2600);
	let ctaEl = $state<HTMLButtonElement>();

	// Start keyboard focus on the main call to action.
	$effect(() => {
		ctaEl?.focus({ preventScroll: true });
	});
</script>

<noscript><style>.flo-env { display: none !important; }</style></noscript>

{#if gate.stage !== 'gone'}
	<div
		class="flo-env"
		class:opening={gate.stage === 'opening'}
		bind:this={gate.el}
		role="dialog"
		aria-modal="true"
		tabindex="-1"
		aria-label={ui('openInvitation', lang)}
		onkeydown={gate.trapTab}
	>
		<div class="petals" aria-hidden="true">
			{#each Array(14) as _, i (i)}<span style:--i={i}></span>{/each}
		</div>

		{#if invocation}<p class="invocation">{invocation}</p>{/if}

		<div class="envelope">
			<div class="back" aria-hidden="true"></div>
			<div class="card" aria-hidden="true">
				<Blossom class="card-bloom" />
				<p class="card-names">{names}</p>
			</div>
			<div class="pocket" aria-hidden="true"></div>
			<div class="flap" aria-hidden="true"></div>
			<button type="button" class="seal" onclick={gate.open} aria-label={ui('openInvitation', lang)}>
				<span>{monogram}</span>
			</button>
		</div>

		{#if line}<p class="line">{line}</p>{/if}
		<button type="button" class="cta" bind:this={ctaEl} onclick={gate.open}>{ui('openInvitation', lang)}</button>
	</div>
{/if}

<style>
	.flo-env {
		position: fixed;
		inset: 0;
		z-index: 60;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 1.6rem;
		padding: 1.5rem;
		overflow: hidden;
		background:
			radial-gradient(120% 80% at 50% 20%, var(--fl-paper) 0%, var(--fl-bg) 60%, var(--fl-bg-2) 100%);
		color: var(--fl-ink);
		transition: opacity 0.9s ease 1.7s, visibility 0s linear 2.6s;
	}
	.flo-env.opening {
		opacity: 0;
		visibility: hidden;
	}

	.invocation {
		font-family: var(--fl-display);
		font-size: 1rem;
		letter-spacing: 0.2em;
		color: var(--fl-accent);
		margin: 0;
	}
	.line {
		max-width: 26rem;
		margin: 0;
		text-align: center;
		font-style: italic;
		font-size: 1.15rem;
		color: var(--fl-muted);
	}

	/* ---------- envelope ---------- */
	.envelope {
		position: relative;
		width: min(78vw, 360px);
		aspect-ratio: 3 / 2;
		perspective: 1200px;
		filter: drop-shadow(0 18px 30px rgb(60 30 30 / 0.16));
	}
	.back,
	.pocket {
		position: absolute;
		inset: 0;
		border-radius: 6px;
		background: var(--fl-envelope);
	}
	.pocket {
		z-index: 3;
		background: linear-gradient(180deg, var(--fl-envelope-2), var(--fl-envelope));
		/* The front of the envelope: everything below the V where the flap closes. */
		clip-path: polygon(0 0, 50% 60%, 100% 0, 100% 100%, 0 100%);
		border-radius: 0 0 6px 6px;
	}
	.flap {
		position: absolute;
		inset: 0 0 auto 0;
		height: 62%;
		z-index: 4;
		background: var(--fl-envelope-3);
		clip-path: polygon(0 0, 100% 0, 50% 100%);
		transform-origin: top center;
		transition: transform 0.9s cubic-bezier(0.5, 0, 0.3, 1), z-index 0s linear 0.45s;
		backface-visibility: hidden;
	}
	.card {
		position: absolute;
		left: 7%;
		right: 7%;
		top: 8%;
		bottom: 6%;
		z-index: 2;
		display: grid;
		place-items: center;
		align-content: center;
		gap: 0.2rem;
		border-radius: 4px;
		background: var(--fl-paper);
		box-shadow: 0 2px 10px rgb(0 0 0 / 0.08);
		transition: transform 1.1s cubic-bezier(0.3, 0.7, 0.2, 1) 0.75s;
	}
	.card :global(.card-bloom) {
		width: 2.6rem;
		height: 2.6rem;
	}
	.card-names {
		margin: 0;
		font-family: var(--fl-script);
		font-size: 1.7rem;
		line-height: 1.1;
		color: var(--fl-accent);
		text-align: center;
		padding: 0 0.6rem;
	}
	.seal {
		position: absolute;
		left: 50%;
		top: 62%;
		z-index: 5;
		translate: -50% -50%;
		display: grid;
		place-items: center;
		width: 4.4rem;
		height: 4.4rem;
		border: 0;
		border-radius: 50%;
		cursor: pointer;
		color: var(--fl-on-accent);
		background: radial-gradient(circle at 35% 30%, var(--fl-seal-hi), var(--fl-seal) 65%);
		box-shadow:
			0 0 0 4px color-mix(in srgb, var(--fl-seal) 35%, transparent),
			0 6px 14px rgb(0 0 0 / 0.22);
		font-family: var(--fl-display);
		font-size: 1rem;
		letter-spacing: 0.04em;
		transition: transform 0.25s ease, opacity 0.4s ease;
	}
	.seal:hover {
		transform: scale(1.05);
	}
	.seal:focus-visible,
	.cta:focus-visible {
		outline: 2px solid var(--fl-accent);
		outline-offset: 4px;
	}
	.cta {
		border: 1px solid var(--fl-accent);
		border-radius: var(--inv-button-radius, 999px);
		padding: 0.7rem 1.8rem;
		background: transparent;
		color: var(--fl-accent);
		font: inherit;
		font-size: 1.05rem;
		letter-spacing: 0.08em;
		cursor: pointer;
		transition: background 0.2s ease, color 0.2s ease;
	}
	.cta:hover {
		background: var(--fl-accent);
		color: var(--fl-on-accent);
	}

	.opening .seal {
		opacity: 0;
		transform: scale(0.6);
	}
	.opening .flap {
		transform: rotateX(180deg);
		z-index: 1;
	}
	.opening .card {
		transform: translateY(-62%);
		z-index: 6;
		transition-property: transform, z-index;
		transition-delay: 0.75s, 1.2s;
	}
	.opening .cta,
	.opening .line,
	.opening .invocation {
		opacity: 0;
		transition: opacity 0.4s ease;
	}

	/* ---------- falling petals ---------- */
	.petals span {
		position: absolute;
		top: -6vh;
		left: calc((var(--i) * 7.3%) + 2%);
		width: 12px;
		height: 9px;
		border-radius: 70% 0 70% 0;
		background: var(--fl-petal);
		opacity: 0.7;
		animation: fall calc(9s + (var(--i) * 0.7s)) linear calc(var(--i) * -1.3s) infinite;
	}
	.petals span:nth-child(3n) {
		background: var(--fl-petal-2);
	}
	@keyframes fall {
		from { transform: translate3d(0, 0, 0) rotate(0deg); }
		50% { transform: translate3d(4vw, 55vh, 0) rotate(200deg); }
		to { transform: translate3d(-2vw, 112vh, 0) rotate(400deg); }
	}

	@media (prefers-reduced-motion: reduce) {
		.petals { display: none; }
		.flo-env { transition: opacity 0.4s ease, visibility 0s linear 0.45s; }
		.flap, .card, .seal { transition: none; }
	}
	:global([data-motion='none']) .petals { display: none; }
	:global([data-motion='none']) .flo-env { transition: opacity 0.4s ease, visibility 0s linear 0.45s; }
	:global([data-motion='none']) .flap,
	:global([data-motion='none']) .card,
	:global([data-motion='none']) .seal { transition: none; }
</style>
