<script lang="ts">
	import type { Ornament } from './ornaments.ts';
	import { ui } from '#lib/invitation/i18n.ts';
	import { OpeningGate } from '../shared/gate.svelte.ts';
	import type { Lang } from '#lib/invitation/schema.ts';

	let {
		lang,
		monogram,
		invocation,
		line,
		TopOrnament,
		CenterOrnament,
		onopen
	}: {
		lang: Lang;
		monogram: string;
		invocation: string;
		line: string;
		TopOrnament?: Ornament;
		CenterOrnament?: Ornament;
		onopen: () => void;
	} = $props();

	const gate = new OpeningGate(() => onopen(), 2400);
	let ctaEl = $state<HTMLButtonElement>();

	// Start keyboard focus on the main call to action.
	$effect(() => {
		ctaEl?.focus({ preventScroll: true });
	});
</script>

<noscript><style>.tr-curtain { display: none !important; }</style></noscript>

{#if gate.stage !== 'gone'}
	<div
		class="tr-curtain"
		class:opening={gate.stage === 'opening'}
		bind:this={gate.el}
		role="dialog"
		aria-modal="true"
		tabindex="-1"
		aria-label={ui('openInvitation', lang)}
		onkeydown={gate.trapTab}
	>
		<div class="panel left" aria-hidden="true"></div>
		<div class="panel right" aria-hidden="true"></div>
		<TopOrnament class="toran" />

		<div class="ui">
			{#if invocation}<p class="invocation">{invocation}</p>{/if}
			<CenterOrnament class="gate-lamp" />
			<button type="button" class="medallion" onclick={gate.open} aria-label={ui('openInvitation', lang)}>
				<span>{monogram}</span>
			</button>
			{#if line}<p class="line">{line}</p>{/if}
			<button type="button" class="cta" bind:this={ctaEl} onclick={gate.open}>{ui('openInvitation', lang)}</button>
		</div>
	</div>
{/if}

<style>
	.tr-curtain {
		position: fixed;
		inset: 0;
		z-index: 60;
		display: grid;
		place-items: center;
		overflow: hidden;
		transition: visibility 0s linear 2.4s;
	}
	.tr-curtain.opening {
		visibility: hidden;
	}
	.panel {
		position: absolute;
		top: 0;
		bottom: 0;
		width: 51%;
		background:
			linear-gradient(180deg, rgb(0 0 0 / 0.25), transparent 30%, transparent 70%, rgb(0 0 0 / 0.35)),
			repeating-linear-gradient(90deg, var(--tr-silk) 0 22px, var(--tr-silk-2) 30px, var(--tr-silk) 44px);
		transition: transform 2s cubic-bezier(0.7, 0, 0.25, 1) 0.3s;
	}
	.panel.left {
		left: 0;
		box-shadow: inset -3px 0 0 var(--tr-gold), inset -6px 0 0 var(--tr-silk-2), inset -7px 0 0 var(--tr-gold-2);
		transform-origin: left center;
	}
	.panel.right {
		right: 0;
		box-shadow: inset 3px 0 0 var(--tr-gold), inset 6px 0 0 var(--tr-silk-2), inset 7px 0 0 var(--tr-gold-2);
		transform-origin: right center;
	}
	.opening .panel.left {
		transform: translateX(-102%) scaleX(0.7);
	}
	.opening .panel.right {
		transform: translateX(102%) scaleX(0.7);
	}
	.tr-curtain :global(.toran) {
		position: absolute;
		top: 0;
		left: 0;
		width: 100%;
		height: clamp(56px, 9vw, 90px);
		z-index: 2;
		transition: transform 1.2s ease 0.2s;
	}
	.opening :global(.toran) {
		transform: translateY(-110%);
	}

	.ui {
		position: relative;
		z-index: 3;
		display: grid;
		justify-items: center;
		gap: 1.1rem;
		padding: 5rem 1.5rem 2rem;
		text-align: center;
		color: var(--tr-on-silk);
		transition: opacity 0.5s ease;
	}
	.ui::before {
		content: '';
		position: absolute;
		inset: 8% -20%;
		z-index: -1;
		background: radial-gradient(closest-side, var(--tr-deep) 0%, color-mix(in srgb, var(--tr-deep) 75%, transparent) 55%, transparent 100%);
	}
	.opening .ui {
		opacity: 0;
	}
	.invocation {
		margin: 0;
		font-family: var(--tr-display);
		font-size: 1rem;
		letter-spacing: 0.18em;
		color: var(--tr-gold-2);
	}
	.ui :global(.gate-lamp) {
		width: 4.5rem;
		height: 4.5rem;
		margin-bottom: -0.6rem;
	}
	.medallion {
		display: grid;
		place-items: center;
		width: 9rem;
		height: 9rem;
		border-radius: 50%;
		border: 2px solid var(--tr-gold);
		outline: 1px solid var(--tr-gold);
		outline-offset: 6px;
		background: radial-gradient(circle at 50% 35%, var(--tr-silk-2), var(--tr-deep));
		color: var(--tr-gold-2);
		font-family: var(--tr-display);
		font-size: 1.6rem;
		letter-spacing: 0.06em;
		cursor: pointer;
		box-shadow: 0 10px 30px rgb(0 0 0 / 0.35);
		transition: transform 0.25s ease;
	}
	.medallion:hover {
		transform: scale(1.04);
	}
	.line {
		max-width: 24rem;
		margin: 0.4rem 0 0;
		font-style: italic;
		font-size: 1.15rem;
		color: var(--tr-on-silk);
	}
	.cta {
		margin-top: 0.4rem;
		padding: 0.75rem 1.9rem;
		border: 0;
		border-radius: var(--inv-button-radius, 999px);
		background: linear-gradient(135deg, var(--tr-gold-2), var(--tr-gold));
		color: var(--tr-deep);
		font: inherit;
		font-size: 1.05rem;
		font-weight: 600;
		letter-spacing: 0.06em;
		cursor: pointer;
		box-shadow: 0 6px 16px rgb(0 0 0 / 0.3);
	}
	.medallion:focus-visible,
	.cta:focus-visible {
		outline: 2px solid var(--tr-gold-2);
		outline-offset: 5px;
	}

	@media (prefers-reduced-motion: reduce) {
		.panel, .tr-curtain :global(.toran) { transition: none; }
		.opening .panel, .opening :global(.toran) { opacity: 0; }
		.tr-curtain { transition: visibility 0s linear 0.45s; }
	}
	:global([data-motion='none']) .panel,
	:global([data-motion='none']) .tr-curtain :global(.toran) { transition: none; }
	:global([data-motion='none']) .opening .panel,
	:global([data-motion='none']) .opening :global(.toran) { opacity: 0; }
	:global([data-motion='none']) .tr-curtain { transition: visibility 0s linear 0.45s; }
</style>
