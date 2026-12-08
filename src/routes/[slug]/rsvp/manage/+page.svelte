<script lang="ts">
	import { ui, type UiKey } from '#lib/invitation/i18n.ts';
	import { telHref } from '#lib/templates/shared/view.svelte.ts';
	import Button from '#lib/ui/Button.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const t = (key: UiKey) => ui(key, data.lang);
</script>

<svelte:head>
	<title>{t('rsvpManage')} · DearGather</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<main class="mx-auto grid min-h-screen max-w-xl content-start gap-6 px-4 py-12 text-ink sm:py-20" lang={data.lang}>
	<h1 class="font-serif text-4xl">{t('rsvpManage')}</h1>
	{#if form?.removed}
		<p role="status">{t('rsvpRemoved')}</p>
	{:else if data.hasReply}
		<form method="POST" class="grid justify-items-start gap-4 rounded-2xl border border-line bg-card p-5 sm:p-6">
			<p id="remove-explanation">{t('rsvpRemoveConfirm')}</p>
			<Button type="submit" variant="danger" name="confirm" value="remove" aria-describedby="remove-explanation">{t('rsvpRemove')}</Button>
		</form>
	{:else}
		<p>{t('rsvpNoDeviceReply')}</p>
		{#if data.contacts.length}
			<ul class="grid gap-2">
				{#each data.contacts as contact}
					<li><a class="underline underline-offset-4" href={telHref(contact.phone)}>{contact.name} · {contact.phone}</a></li>
				{/each}
			</ul>
		{/if}
	{/if}
	{#if form?.changed}
		<p class="text-danger" role="alert">{t('rsvpErrorChanged')}</p>
	{/if}
	<a class="justify-self-start underline underline-offset-4" href="/{data.slug}?lang={data.lang}&gate=0">{t('rsvpInvitationBack')}</a>
</main>
