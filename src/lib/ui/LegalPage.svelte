<script lang="ts">
	import SkipLink, { MAIN_ID } from '#lib/ui/SkipLink.svelte';
	import '@fontsource/cormorant-garamond/400.css';
	import '@fontsource/cinzel/400.css';
	import '@fontsource-variable/inter';
	import type { Snippet } from 'svelte';
	import BrandLockup from '#lib/ui/BrandLockup.svelte';
	import SiteFooter from '#lib/ui/SiteFooter.svelte';

	let { title, effective, children }: { title: string; effective: string; children: Snippet } = $props();
</script>

<svelte:head>
	<title>{title} · DearGather</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<div class="landing host min-h-svh bg-paper px-4 font-sans text-ink antialiased">
	<SkipLink />
	<header class="mx-auto flex h-16 max-w-5xl items-center">
		<a href="/" aria-label="DearGather home" data-sveltekit-reload><BrandLockup height={20} /></a>
	</header>

	<main id={MAIN_ID} tabindex="-1" class="focus:outline-none legal-copy mx-auto max-w-2xl pt-[6vh] pb-20">
		<h1 class="font-serif text-5xl leading-[1.05] font-normal">{title}</h1>
		<p>Effective {effective}</p>
		{@render children()}
	</main>

	<SiteFooter />
</div>

<style>
	.legal-copy :global(h2) {
		margin-top: 2.5rem;
		font: normal 1.5rem/1.35 var(--font-serif);
		color: var(--color-ink);
	}
	.legal-copy :global(p), .legal-copy :global(ul) {
		margin-top: 0.75rem;
		line-height: 1.625;
		color: var(--color-muted);
	}
	.legal-copy :global(ul) {
		list-style: disc;
		padding-inline-start: 1.5rem;
	}
	.legal-copy :global(li + li) {
		margin-top: 0.5rem;
	}
	.legal-copy :global(a) {
		color: var(--color-accent);
		text-decoration: underline;
		text-underline-offset: 0.25rem;
	}
</style>
