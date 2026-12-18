<script lang="ts">
	import SkipLink, { MAIN_ID } from '#lib/ui/SkipLink.svelte';
	import '@fontsource/cormorant-garamond/400.css';
	import '@fontsource/cormorant-garamond/500.css';
	import '@fontsource/cormorant-garamond/400-italic.css';
	import '@fontsource/cinzel/400.css';
	import '@fontsource-variable/inter';
	import SignOutIcon from 'phosphor-svelte/lib/SignOutIcon';
	import RobotIcon from 'phosphor-svelte/lib/RobotIcon';
	import type { Snippet } from 'svelte';
	import Button from './Button.svelte';
	import BrandLockup from './BrandLockup.svelte';

	// fragmentLink: the page reads a secret from the URL fragment (see SkipLink).
	let { email, wide = false, fragmentLink = false, children }: { email?: string | null; wide?: boolean; fragmentLink?: boolean; children: Snippet } = $props();

	let signingOut = $state(false);
	const initial = $derived((email ?? '?').trim().charAt(0).toUpperCase());

	async function signOut() {
		signingOut = true;
		const csrf = document.cookie
			.split('; ')
			.find((c) => c.startsWith('dg.csrf='))
			?.slice('dg.csrf='.length);
		const response = await fetch('/auth/sign-out', {
			method: 'POST',
			headers: { 'x-authfn-csrf': decodeURIComponent(csrf ?? '') }
		}).catch(() => undefined);
		// Changes are paused (read-only mode): the session is still active, so say so instead of leaving.
		if (response?.status === 503) {
			signingOut = false;
			alert(await response.text());
			return;
		}
		location.assign('/');
	}
</script>

<div class="host min-h-svh bg-paper font-sans text-[0.95rem] text-ink antialiased">
	<SkipLink afterMount={fragmentLink} />
	<header class="border-b border-line/70">
		<div class="mx-auto flex h-14 items-center justify-between gap-4 px-4 {wide ? 'max-w-7xl' : 'max-w-5xl'}">
			<a href={email ? '/dashboard' : '/'} data-sveltekit-reload={email ? undefined : true} class="flex items-center gap-2.5 no-underline">
				<BrandLockup height={18} />
			</a>
			{#if email}
				<div class="flex min-w-0 items-center gap-2">
					<Button size="sm" variant="ghost" icon={RobotIcon} href="/dashboard/agents" aria-label="AI agents">
						<span class="hidden sm:inline">AI agents</span>
					</Button>
					<span class="grid size-8 shrink-0 place-items-center rounded-full bg-line/70 text-sm font-medium" aria-hidden="true">{initial}</span>
					<span class="hidden max-w-[14rem] truncate text-sm text-muted sm:inline" title={email}>{email}</span>
					<Button size="sm" variant="ghost" icon={SignOutIcon} onclick={signOut} disabled={signingOut} aria-label="Sign out ({email})">
						<span class="hidden sm:inline">Sign out</span>
					</Button>
				</div>
			{/if}
		</div>
	</header>
	<main id={MAIN_ID} tabindex="-1" class="focus:outline-none mx-auto px-4 pt-6 pb-24 {wide ? 'max-w-7xl' : 'max-w-5xl'}">
		{@render children()}
	</main>
</div>
