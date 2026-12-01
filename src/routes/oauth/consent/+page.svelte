<script lang="ts">
	import Button from '#lib/ui/Button.svelte';
	import PlugsConnectedIcon from 'phosphor-svelte/lib/PlugsConnectedIcon';
	import WarningCircleIcon from 'phosphor-svelte/lib/WarningCircleIcon';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head>
	<title>Connect an app · DearGather</title>
</svelte:head>

<div class="mx-auto mt-10 max-w-md rounded-2xl border border-line bg-card p-6">
	{#if 'error' in data && data.error}
		<h1 class="flex items-center gap-2 font-serif text-3xl font-normal"><WarningCircleIcon size={28} class="text-danger" /> Can't connect</h1>
		<p class="mt-3 text-muted">{data.error}</p>
	{:else if 'name' in data}
		<h1 class="flex items-center gap-2 font-serif text-3xl font-normal"><PlugsConnectedIcon size={28} class="text-accent" /> Connect an app</h1>
		<p class="mt-4"><strong>{data.name}</strong> wants to work on your DearGather invitations{data.email ? ` (${data.email})` : ''}.</p>
		<p class="ed-hint mt-1">It will return to <code class="font-mono">{data.redirectHost}</code>. Only allow it if you started connecting this app just now.</p>
		<ul class="mt-4 list-disc space-y-1 pl-5 text-sm">
			<li>It can create invitations, edit drafts, upload photos and music, and read RSVPs.</li>
			<li>It can't publish, unpublish or delete: it asks you, and nothing goes live until you publish.</li>
			<li>You can disconnect it any time in Dashboard → AI agents.</li>
		</ul>
		<div class="mt-6 flex flex-wrap justify-end gap-2">
			<form method="POST" action="/oauth/consent/decide" class="contents">
				<input type="hidden" name="query" value={data.query} />
				<Button type="submit" name="decision" value="deny">Cancel</Button>
				<Button type="submit" name="decision" value="allow" variant="primary" icon={PlugsConnectedIcon}>Allow</Button>
			</form>
		</div>
	{/if}
</div>
