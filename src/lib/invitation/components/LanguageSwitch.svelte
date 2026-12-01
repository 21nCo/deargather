<script lang="ts">
	import { page } from '$app/state';
	import { LANGUAGES, type Lang } from '../schema.ts';
	import { ui } from '../i18n.ts';

	let { lang, available, class: cls = '' }: { lang: Lang; available: Lang[]; class?: string } = $props();

	/** Keep other query parameters (e.g. ?gate=0 in previews) when switching language. */
	function hrefFor(l: Lang): string {
		const params = new URLSearchParams(page.url.search);
		params.set('lang', l);
		return `?${params}`;
	}
</script>

{#if available.length > 1}
	<nav class="langs {cls}" aria-label={ui('language', lang)}>
		{#each available as l (l)}
			<a
				href={hrefFor(l)}
				hreflang={l}
				lang={l}
				aria-current={l === lang ? 'true' : undefined}
				data-sveltekit-noscroll
				data-sveltekit-replacestate>{LANGUAGES[l].native}</a
			>
		{/each}
	</nav>
{/if}

<style>
	.langs {
		display: inline-flex;
		flex-wrap: wrap;
		justify-content: flex-end;
		gap: 2px;
		padding: 3px;
		border-radius: 1.125rem;
		border: 1px solid var(--inv-line, currentColor);
		background: var(--inv-chip-bg, rgb(0 0 0 / 0.5));
		backdrop-filter: blur(8px);
	}
	a {
		padding: 0.3rem 0.75rem;
		border-radius: 999px;
		font-size: 0.8rem;
		color: var(--inv-muted, inherit);
		text-decoration: none;
		line-height: 1.2;
		white-space: nowrap;
	}
	a[aria-current='true'] {
		background: var(--inv-accent, currentColor);
		color: var(--inv-on-accent, #000);
	}
	@media (max-width: 40rem) {
		.langs {
			max-inline-size: 100%;
			border-radius: 1.75rem;
		}
		a {
			display: inline-flex;
			align-items: center;
			justify-content: center;
			min-inline-size: 44px;
			min-block-size: 44px;
		}
	}
</style>
