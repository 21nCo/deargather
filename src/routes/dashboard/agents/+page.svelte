<script lang="ts">
	import { enhance } from '$app/forms';
	import Button from '#lib/ui/Button.svelte';
	import IconButton from '#lib/ui/IconButton.svelte';
	import ArrowLeftIcon from 'phosphor-svelte/lib/ArrowLeftIcon';
	import RobotIcon from 'phosphor-svelte/lib/RobotIcon';
	import KeyIcon from 'phosphor-svelte/lib/KeyIcon';
	import CopyIcon from 'phosphor-svelte/lib/CopyIcon';
	import CheckIcon from 'phosphor-svelte/lib/CheckIcon';
	import TrashIcon from 'phosphor-svelte/lib/TrashIcon';
	import WarningCircleIcon from 'phosphor-svelte/lib/WarningCircleIcon';
	import PlugIcon from 'phosphor-svelte/lib/PlugIcon';
	import PlugsConnectedIcon from 'phosphor-svelte/lib/PlugsConnectedIcon';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const fmt = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
	const created = $derived(form && 'token' in form ? form : null);
	const createError = $derived(form && 'error' in form && form.action === 'create' ? form.error : '');
	const revokeError = $derived(form && 'error' in form && form.action === 'revoke' ? form.error : '');
	const disconnectError = $derived(form && 'error' in form && form.action === 'disconnect' ? form.error : '');
	const shownToken = $derived(created?.token ?? '<your token>');

	const claudeCodeSignIn = $derived(`claude mcp add --transport http deargather ${data.mcpUrl}`);
	const jsonSignIn = $derived(JSON.stringify({ mcpServers: { deargather: { url: data.mcpUrl } } }, null, 2));
	const claudeCode = $derived(`claude mcp add --transport http deargather ${data.mcpUrl} --header "Authorization: Bearer ${shownToken}"`);
	const jsonConfig = $derived(
		JSON.stringify({ mcpServers: { deargather: { url: data.mcpUrl, headers: { Authorization: `Bearer ${shownToken}` } } } }, null, 2)
	);

	let copied = $state('');
	async function copy(key: string, value: string) {
		try {
			await navigator.clipboard.writeText(value);
			copied = key;
			setTimeout(() => (copied = copied === key ? '' : copied), 2000);
		} catch {
			copied = '';
		}
	}
</script>

<svelte:head>
	<title>AI agents · DearGather</title>
</svelte:head>

<a href="/dashboard" class="inline-flex items-center gap-1.5 text-sm text-muted no-underline hover:text-ink">
	<ArrowLeftIcon size={16} /> All invitations
</a>

<h1 class="mt-3 flex items-center gap-3 font-serif text-4xl font-normal"><RobotIcon size={30} class="text-accent" /> AI agents</h1>
<p class="mt-2 max-w-2xl text-muted">
	Let an AI assistant (Claude, ChatGPT, Cursor and others that support MCP) build and edit your invitations. It can write the
	content, add events, upload photos and check RSVPs, but it can't publish, unpublish or delete anything: when it's done,
	it asks you to publish, and nothing goes live until you do.
</p>

<section class="mt-6 rounded-2xl border border-line bg-card p-5" aria-labelledby="connect">
	<h2 id="connect" class="ed-label flex items-center gap-2"><PlugIcon size={16} /> Connect your assistant</h2>
	<p class="ed-hint mt-2">Add DearGather as an MCP server at this address. Your assistant opens DearGather, you sign in and allow it, and it's connected.</p>
	<div class="mt-1.5 flex items-center gap-1 rounded-xl border border-line bg-paper py-1 pr-1 pl-3">
		<code class="min-w-0 flex-1 truncate font-mono text-sm">{data.mcpUrl}</code>
		<IconButton icon={copied === 'url' ? CheckIcon : CopyIcon} label={copied === 'url' ? 'Copied' : 'Copy address'} onclick={() => copy('url', data.mcpUrl)} />
	</div>

	<p class="mt-4 text-sm font-medium">Claude (claude.ai and the Claude apps)</p>
	<p class="ed-hint mt-1">Settings → Connectors → Add custom connector, paste the address above, then Connect.</p>

	<p class="mt-4 text-sm font-medium">Claude Code</p>
	<div class="mt-1.5 flex items-start gap-1 rounded-xl border border-line bg-paper py-1 pr-1 pl-3">
		<pre class="min-w-0 flex-1 overflow-x-auto py-2 font-mono text-xs whitespace-pre-wrap break-all">{claudeCodeSignIn}</pre>
		<IconButton icon={copied === 'cc-in' ? CheckIcon : CopyIcon} label={copied === 'cc-in' ? 'Copied' : 'Copy command'} onclick={() => copy('cc-in', claudeCodeSignIn)} />
	</div>
	<p class="ed-hint mt-1">Then run <code class="font-mono">/mcp</code> in Claude Code and choose DearGather to sign in.</p>

	<p class="mt-4 text-sm font-medium">Cursor, VS Code and other apps with an MCP config file</p>
	<div class="mt-1.5 flex items-start gap-1 rounded-xl border border-line bg-paper py-1 pr-1 pl-3">
		<pre class="min-w-0 flex-1 overflow-x-auto py-2 font-mono text-xs">{jsonSignIn}</pre>
		<IconButton icon={copied === 'json-in' ? CheckIcon : CopyIcon} label={copied === 'json-in' ? 'Copied' : 'Copy config'} onclick={() => copy('json-in', jsonSignIn)} />
	</div>
	<p class="ed-hint mt-3">Then ask, for example: “Make a wedding invitation for Avery and Jordan on 12 June 2027 in Chicago, with a welcome dinner, the ceremony and a reception, in English and Spanish.”</p>
</section>

<section class="mt-4 rounded-2xl border border-line bg-card p-5" aria-labelledby="apps">
	<h2 id="apps" class="ed-label flex items-center gap-2"><PlugsConnectedIcon size={16} /> Connected apps</h2>
	{#if disconnectError}<p class="mt-2 text-sm text-danger" role="alert">{disconnectError}</p>{/if}
	{#if form && 'disconnected' in form}<p class="mt-2 text-sm text-muted" role="status">Disconnected. That app can no longer reach your account.</p>{/if}
	{#if data.apps.length}
		<ul class="mt-2 divide-y divide-line">
			{#each data.apps as a (a.id)}
				<li class="flex items-center gap-3 py-3">
					<div class="min-w-0 flex-1">
						<p class="font-medium">{a.name}</p>
						<p class="text-sm text-muted">connected {fmt.format(new Date(a.createdAt))} · last active {fmt.format(new Date(a.refreshedAt))}</p>
					</div>
					<form
						method="POST"
						action="?/disconnect"
						use:enhance={({ cancel }) => {
							if (!confirm(`Disconnect “${a.name}”? It will need to sign in again.`)) cancel();
						}}
					>
						<input type="hidden" name="id" value={a.id} />
						<IconButton type="submit" icon={TrashIcon} tone="danger" label="Disconnect {a.name}" />
					</form>
				</li>
			{/each}
		</ul>
	{:else}
		<p class="ed-hint mt-2">No apps connected yet.</p>
	{/if}
</section>

<section class="mt-4 rounded-2xl border border-line bg-card p-5" aria-labelledby="new-token">
	<h2 id="new-token" class="ed-label flex items-center gap-2"><KeyIcon size={16} /> Tokens, for apps without sign-in</h2>
	<p class="ed-hint mt-2">Some assistants and scripts can't sign in. Create a token and add it to them as a bearer token instead.</p>
	{#if created}
		<div class="mt-3 rounded-xl border border-accent/50 bg-paper p-4" role="status">
			<p class="font-medium">Token for “{created.name}”</p>
			<p class="ed-hint mt-1">Copy it now: it won't be shown again. Anyone with it can edit your invitations, so keep it private.</p>
			<div class="mt-3 flex items-center gap-1 rounded-xl border border-line bg-card py-1 pr-1 pl-3">
				<code class="min-w-0 flex-1 truncate font-mono text-sm">{created.token}</code>
				<IconButton icon={copied === 'token' ? CheckIcon : CopyIcon} label={copied === 'token' ? 'Copied' : 'Copy token'} onclick={() => copy('token', created.token ?? '')} />
			</div>
		</div>
	{/if}
	<form method="POST" action="?/create" class="mt-3 flex flex-wrap items-end gap-2" use:enhance={() => async ({ update }) => update({ reset: true })}>
		<label class="min-w-56 flex-1">
			<span class="ed-hint">Name, so you can tell tokens apart</span>
			<input name="name" maxlength="60" required placeholder="Claude on my laptop" class="ed-input mt-1 w-full" autocomplete="off" />
		</label>
		<Button type="submit" variant="primary" icon={KeyIcon}>Create token</Button>
	</form>
	{#if createError}<p class="mt-2 flex items-center gap-1.5 text-sm text-danger" role="alert"><WarningCircleIcon size={16} /> {createError}</p>{/if}

	<details class="mt-4">
		<summary class="cursor-pointer text-sm font-medium">How to use a token</summary>
		<p class="mt-3 text-sm font-medium">Claude Code</p>
		<div class="mt-1.5 flex items-start gap-1 rounded-xl border border-line bg-paper py-1 pr-1 pl-3">
			<pre class="min-w-0 flex-1 overflow-x-auto py-2 font-mono text-xs whitespace-pre-wrap break-all">{claudeCode}</pre>
			<IconButton icon={copied === 'cc' ? CheckIcon : CopyIcon} label={copied === 'cc' ? 'Copied' : 'Copy command'} onclick={() => copy('cc', claudeCode)} />
		</div>
		<p class="mt-4 text-sm font-medium">Apps with an MCP config file</p>
		<div class="mt-1.5 flex items-start gap-1 rounded-xl border border-line bg-paper py-1 pr-1 pl-3">
			<pre class="min-w-0 flex-1 overflow-x-auto py-2 font-mono text-xs">{jsonConfig}</pre>
			<IconButton icon={copied === 'json' ? CheckIcon : CopyIcon} label={copied === 'json' ? 'Copied' : 'Copy config'} onclick={() => copy('json', jsonConfig)} />
		</div>
	</details>

	<h3 class="mt-5 text-sm font-medium">Your tokens</h3>
	{#if revokeError}<p class="mt-2 text-sm text-danger" role="alert">{revokeError}</p>{/if}
	{#if form && 'revoked' in form}<p class="mt-2 text-sm text-muted" role="status">Token revoked. Agents using it can no longer reach your account.</p>{/if}
	{#if data.tokens.length}
		<ul class="mt-2 divide-y divide-line">
			{#each data.tokens as t (t.id)}
				<li class="flex items-center gap-3 py-3">
					<div class="min-w-0 flex-1">
						<p class="font-medium">{t.name}</p>
						<p class="text-sm text-muted">
							created {fmt.format(new Date(t.createdAt))} ·
							{t.lastUsedAt ? `last used ${fmt.format(new Date(t.lastUsedAt))}` : 'not used yet'}
						</p>
					</div>
					<form
						method="POST"
						action="?/revoke"
						use:enhance={({ cancel }) => {
							if (!confirm(`Revoke “${t.name}”? Agents using it will stop working.`)) cancel();
						}}
					>
						<input type="hidden" name="id" value={t.id} />
						<IconButton type="submit" icon={TrashIcon} tone="danger" label="Revoke {t.name}" />
					</form>
				</li>
			{/each}
		</ul>
	{:else}
		<p class="ed-hint mt-2">No tokens yet.</p>
	{/if}
</section>
