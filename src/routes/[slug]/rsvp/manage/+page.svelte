<script lang="ts">
	import { UI, ui, type UiKey } from '#lib/invitation/i18n.ts';
	import { telHref } from '#lib/templates/shared/view.svelte.ts';
	import Button from '#lib/ui/Button.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const language = $derived(Object.hasOwn(UI.rsvpManage, data.lang) ? data.lang : 'en');
	const t = (key: UiKey) => ui(key, data.lang);
</script>

<svelte:head>
	<title>{t('rsvpManage')} · DearGather</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<!-- Outside an invitation template, so it takes the host colours (light or dark with the browser) on their own background. -->
<div class="host min-h-svh bg-paper font-sans text-ink antialiased">
	<main class="mx-auto grid max-w-xl content-start gap-6 px-4 py-12 sm:py-20" lang={language}>
		<h1 class="font-serif text-4xl">{t('rsvpManage')}</h1>
		{#if form?.removed}
			<p role="status">{t('rsvpRemoved')}</p>
		{:else if data.revision}
			<form method="POST" class="grid justify-items-start gap-4 rounded-2xl border border-line bg-card p-5 sm:p-6">
				<input type="hidden" name="revision" value={data.revision} />
				<p id="remove-explanation">{t('rsvpRemoveConfirm')}</p>
				<Button type="submit" variant="danger" name="confirm" value="remove" aria-describedby="remove-explanation">{t('rsvpRemove')}</Button>
			</form>
		{:else}
			<p>{t('rsvpNoDeviceReply')}</p>
			{#if data.contacts.length}
				<ul class="grid gap-2">
					{#each data.contacts as contact}
						<li lang={data.lang}><a class="underline underline-offset-4" href={telHref(contact.phone)}>{contact.name} · {contact.phone}</a></li>
					{/each}
				</ul>
			{/if}
		{/if}
		{#if form?.changed}
			<p class="text-danger" role="alert">{t('rsvpErrorChanged')}</p>
		{/if}
		<a class="justify-self-start underline underline-offset-4" href="/{data.slug}?lang={data.lang}&gate=0">{t('rsvpInvitationBack')}</a>
	</main>
</div>
