<script lang="ts">
	import { templateComponent } from '#lib/templates/registry.ts';
	import { designSchema, invitationContentSchema, langSchema, type Lang } from '#lib/invitation/schema.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	// In the editor (embed=1) the parent window streams unsaved edits; otherwise show the saved draft.
	let live = $state<{ content: typeof data.content; design: typeof data.design; lang: Lang } | null>(null);
	const view = $derived(live ?? { content: data.content, design: data.design, lang: data.lang });
	const Template = $derived(templateComponent(view.design.template));

	$effect(() => {
		if (!data.embed) return;
		const onMessage = (e: MessageEvent) => {
			if (e.origin !== location.origin || e.source !== window.parent) return;
			const msg = e.data as { type?: string; content?: unknown; design?: unknown; lang?: unknown };
			if (msg?.type !== 'dg-preview') return;
			const content = invitationContentSchema.safeParse(msg.content);
			const design = designSchema.safeParse(msg.design);
			const lang = langSchema.safeParse(msg.lang);
			// Mid-edit drafts can be briefly invalid; keep showing the last valid state.
			if (!content.success || !design.success) return;
			live = {
				content: content.data,
				design: design.data,
				lang: lang.success && content.data.languages.available.includes(lang.data) ? lang.data : content.data.languages.default
			};
		};
		window.addEventListener('message', onMessage);
		window.parent.postMessage({ type: 'dg-preview-ready' }, location.origin);
		return () => window.removeEventListener('message', onMessage);
	});
</script>

<svelte:head>
	<title>Preview · {data.title}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

{#if !data.embed}
	<div class="preview-banner" role="status">Draft preview · only you can see this</div>
{/if}
{#key view.design.template}
	<Template content={view.content} design={view.design} lang={view.lang} slug={data.slug} skipGate={data.skipGate || data.embed} hideLanguageSwitch={data.embed} />
{/key}

<style>
	.preview-banner {
		position: fixed;
		left: 50%;
		bottom: max(1rem, env(safe-area-inset-bottom));
		translate: -50% 0;
		z-index: 70;
		padding: 0.4rem 0.9rem;
		border-radius: 999px;
		background: rgb(0 0 0 / 0.75);
		color: #f3e9d7;
		font: 500 0.8rem/1.2 system-ui, sans-serif;
		pointer-events: none;
	}
</style>
