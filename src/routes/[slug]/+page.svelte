<script lang="ts">
	import { page } from '$app/state';
	import { templateComponent } from '#lib/templates/registry.ts';
	import { locale, tx } from '#lib/invitation/i18n.ts';
	import { mainEvent, formatEventDate } from '#lib/invitation/time.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const Template = $derived(templateComponent(data.design.template));
	const c = $derived(data.content);
	const title = $derived(`${data.title} · You're invited`);
	const description = $derived(
		[tx(c.welcome, data.lang, c.languages.default), formatEventDate(mainEvent(c), c.timezone, locale(data.lang, c.region))]
			.filter(Boolean)
			.join(' · ')
	);
	// Generated preview card (names, date, city in the template's style); see [slug]/og.png.
	const image = $derived(new URL(`/${data.slug}/og.png?v=${data.ogVersion}`, page.url.origin).href);
	const canonical = $derived(new URL(`/${data.slug}`, page.url.origin).href);
</script>

<svelte:head>
	<title>{title}</title>
	{#if data.noindex}
		<meta name="robots" content="noindex" />
	{/if}
	<meta name="description" content={description} />
	<meta name="theme-color" content="#0c0a09" />
	<link rel="canonical" href={canonical} />
	<meta property="og:type" content="website" />
	<meta property="og:title" content={title} />
	<meta property="og:description" content={description} />
	<meta property="og:url" content={canonical} />
	<meta property="og:image" content={image} />
	<meta property="og:image:type" content="image/png" />
	<meta property="og:image:width" content="1200" />
	<meta property="og:image:height" content="630" />
	<meta property="og:image:alt" content={title} />
	<meta name="twitter:card" content="summary_large_image" />
	{#each c.languages.available as l (l)}
		<link rel="alternate" hreflang={l} href="{canonical}?lang={l}" />
	{/each}
</svelte:head>

<Template content={c} design={data.design} lang={data.lang} slug={data.slug} skipGate={data.skipGate} rsvp={{ siteKey: data.turnstileSiteKey, preview: false }} />
