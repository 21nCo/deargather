<script lang="ts">
	import SkipLink, { MAIN_ID } from '#lib/ui/SkipLink.svelte';
	import '@fontsource/cormorant-garamond/400.css';
	import '@fontsource/cormorant-garamond/400-italic.css';
	import '@fontsource/cinzel/400.css';
	import '@fontsource-variable/inter';
	import { page } from '$app/state';
	import Button from '#lib/ui/Button.svelte';
	import HouseIcon from 'phosphor-svelte/lib/HouseIcon';
	import ArrowClockwiseIcon from 'phosphor-svelte/lib/ArrowClockwiseIcon';
	import SquaresFourIcon from 'phosphor-svelte/lib/SquaresFourIcon';
	import { READ_ONLY_MESSAGE } from '#lib/read-only-message.ts';

	const notFound = $derived(page.status === 404);
	// Whole path segments only: public invitation slugs such as `preview-night` must get the guest copy.
	const inDashboard = $derived(/^\/(dashboard|preview)(\/|$)/.test(page.url.pathname));
	// No matched route means a mistyped address rather than a missing invitation.
	const missingInvitation = $derived(page.route.id !== null);
	// A change turned away while the site is read-only (an enhanced form gets no status here, only the message).
	const paused = $derived(page.error?.message === READ_ONLY_MESSAGE);
	const title = $derived(
		paused ? 'Changes are paused for a moment.' : notFound ? 'These doors don’t open to anything.' : 'Something went wrong on our side.'
	);
	const text = $derived(
		paused
			? READ_ONLY_MESSAGE
			: notFound
			? inDashboard
				? missingInvitation
					? 'This invitation isn’t in your account. It may have been deleted, or the link is from another account.'
					: 'There’s no page at this address. Your invitations are on the dashboard.'
				: 'The invitation you’re looking for isn’t here. It may not be published yet, or the link may have a typo. Check with whoever sent it.'
			: 'The page couldn’t load just now. Try again in a moment.'
	);
	// Absolute and same-origin, so a path like `//other.site/` can't turn the retry link into an off-site link.
	const retryHref = $derived(page.url.href.split('#')[0]);
</script>

<svelte:head>
	<title>{notFound ? 'Not found' : 'Something went wrong'} · DearGather</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<div class="host grid min-h-svh place-items-center bg-paper px-4 py-16 font-sans text-ink antialiased">
	<SkipLink />
	<main id={MAIN_ID} tabindex="-1" class="focus:outline-none grid max-w-lg justify-items-center text-center">
		<!-- Two carved doors, left ajar: a nod to the invitations' opening gates. -->
		<div class="flex gap-1.5" aria-hidden="true">
			<span class="door h-36 w-16 origin-left rounded-tl-[4rem] border border-accent/60 bg-card" style="transform: perspective(500px) rotateY(28deg)"></span>
			<span class="door h-36 w-16 origin-right rounded-tr-[4rem] border border-accent/60 bg-card" style="transform: perspective(500px) rotateY(-28deg)"></span>
		</div>
		<p class="mt-8 font-display text-xs tracking-[0.3em] text-accent">{paused ? 503 : page.status}</p>
		<h1 class="mt-3 font-serif text-4xl leading-tight font-normal sm:text-5xl">{title}</h1>
		<p class="mt-4 text-muted">{text}</p>
		<div class="mt-8 flex flex-wrap justify-center gap-3">
			{#if notFound}
				{#if inDashboard}
					<Button href="/dashboard" variant="primary" icon={SquaresFourIcon}>Your invitations</Button>
				{:else}
					<Button href="/" data-sveltekit-reload variant="primary" icon={HouseIcon}>Go to DearGather</Button>
				{/if}
			{:else}
				<Button href={retryHref} variant="primary" icon={ArrowClockwiseIcon} data-sveltekit-reload>Try again</Button>
				<Button href="/" data-sveltekit-reload icon={HouseIcon}>Home</Button>
			{/if}
		</div>
	</main>
</div>

<style>
	.door {
		box-shadow: inset 0 0 0 6px color-mix(in oklab, var(--color-paper) 70%, transparent);
	}
</style>
