<script lang="ts">
	import { ui } from '#lib/invitation/i18n.ts';
	import { OpeningGate } from '../shared/gate.svelte.ts';
	import type { Lang } from '#lib/invitation/schema.ts';

	let {
		lang,
		names,
		date,
		line,
		onopen
	}: {
		lang: Lang;
		names: string;
		date: string;
		line: string;
		onopen: () => void;
	} = $props();

	const gate = new OpeningGate(() => onopen(), 1400);
	let ctaEl = $state<HTMLButtonElement>();

	$effect(() => {
		ctaEl?.focus({ preventScroll: true });
	});
</script>

<noscript><style>.mn-cover { display: none !important; }</style></noscript>

{#if gate.stage !== 'gone'}
	<div
		class="mn-cover"
		class:opening={gate.stage === 'opening'}
		bind:this={gate.el}
		role="dialog"
		aria-modal="true"
		tabindex="-1"
		aria-label={ui('openInvitation', lang)}
		onkeydown={gate.trapTab}
	>
		<div class="inner">
			{#if line}<p class="line">{line}</p>{/if}
			<p class="names">{names}</p>
			<p class="date">{date}</p>
			<button type="button" class="cta" bind:this={ctaEl} onclick={gate.open}>
				{ui('openInvitation', lang)}
				<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="1.5" /></svg>
			</button>
		</div>
	</div>
{/if}

<style>
	.mn-cover {
		position: fixed;
		inset: 0;
		z-index: 60;
		display: grid;
		place-items: center;
		padding: 2rem;
		background: var(--mn-bg);
		color: var(--mn-ink);
		transition: transform 1.2s cubic-bezier(0.7, 0, 0.2, 1);
	}
	.mn-cover.opening {
		transform: translateY(-100%);
	}
	.inner {
		max-width: 36rem;
		text-align: center;
		transition: opacity 0.4s ease;
	}
	.opening .inner {
		opacity: 0;
	}
	.line {
		margin: 0 0 1.6rem;
		font-size: 0.95rem;
		color: var(--mn-muted);
	}
	.names {
		margin: 0;
		font-family: var(--mn-display);
		font-size: clamp(2.6rem, 11vw, 4.4rem);
		font-weight: 400;
		line-height: 1.05;
		letter-spacing: -0.01em;
	}
	.mn-cover:not(:lang(en), :lang(es)) .names {
		line-height: 1.35;
	}
	.date {
		margin: 1.2rem 0 0;
		font-size: 0.85rem;
		letter-spacing: 0.24em;
		text-transform: uppercase;
		color: var(--mn-muted);
	}
	.cta {
		display: inline-flex;
		align-items: center;
		gap: 0.6rem;
		margin-top: 2.6rem;
		padding: 0.8rem 1.5rem;
		border: 1px solid var(--mn-ink);
		border-radius: var(--inv-button-radius, 999px);
		background: transparent;
		color: var(--mn-ink);
		font: inherit;
		font-size: 0.95rem;
		cursor: pointer;
		transition: background 0.2s ease, color 0.2s ease;
	}
	.cta svg {
		width: 1.1rem;
		height: 1.1rem;
	}
	.cta:hover {
		background: var(--mn-ink);
		color: var(--mn-bg);
	}
	.cta:focus-visible {
		outline: 2px solid var(--mn-ink);
		outline-offset: 4px;
	}
	@media (prefers-reduced-motion: reduce) {
		.mn-cover { transition: opacity 0.4s ease; }
		.mn-cover.opening { transform: none; opacity: 0; }
	}
	:global([data-motion='none']) .mn-cover { transition: opacity 0.4s ease; }
	:global([data-motion='none']) .mn-cover.opening { transform: none; opacity: 0; }
</style>
