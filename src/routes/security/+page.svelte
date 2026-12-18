<script lang="ts">
	import SkipLink, { MAIN_ID } from '#lib/ui/SkipLink.svelte';
	import '@fontsource/cormorant-garamond/400.css';
	import '@fontsource/cinzel/400.css';
	import '@fontsource-variable/inter';
	import { page } from '$app/state';
	import BrandLockup from '#lib/ui/BrandLockup.svelte';
	import SiteFooter from '#lib/ui/SiteFooter.svelte';
	import { DISCLOSURE_DAYS, POSTMORTEM_DAYS, SECURITY_CONTACT } from '#lib/security.ts';

	const canonical = $derived(new URL('/security', page.url.origin).href);
	const heading = 'mt-10 font-serif text-2xl font-normal text-ink';
	const body = 'mt-2 leading-relaxed text-muted';
	const link = 'text-accent underline underline-offset-4 hover:text-ink';
</script>

<svelte:head>
	<title>Security · DearGather</title>
	<meta name="description" content="How to report a security vulnerability in DearGather, what is in scope, and what happens after you report." />
	<link rel="canonical" href={canonical} />
</svelte:head>

<div class="landing host min-h-svh bg-paper px-4 font-sans text-ink antialiased">
	<SkipLink />
	<header class="mx-auto flex h-16 max-w-5xl items-center">
		<a href="/" data-sveltekit-reload aria-label="DearGather home"><BrandLockup height={20} /></a>
	</header>

	<main id={MAIN_ID} tabindex="-1" class="focus:outline-none mx-auto max-w-2xl pt-[6vh] pb-20">
		<h1 class="font-serif text-5xl leading-[1.05] font-normal">Report a vulnerability</h1>
		<p class="mt-5 text-lg text-muted">If you find a security problem in DearGather, tell us privately first.</p>

		<h2 class={heading}>How to report</h2>
		<p class={body}>
			Email <a class={link} href={`mailto:${SECURITY_CONTACT}`}>{SECURITY_CONTACT}</a>. Please don't open a public issue, pull request or
			discussion for a security problem.
		</p>

		<h2 class={heading}>What to include</h2>
		<p class={body}>The affected URL or component, the steps to reproduce it, what an attacker could do, and how to reach you.</p>

		<h2 class={heading}>Scope</h2>
		<p class={body}>
			In scope: deargather.co and the code in 21nCo/deargather. Test only against invitations and accounts you own, and stop and report as
			soon as you reach data that isn't yours. Don't run denial-of-service tests or send spam. Out of scope: third-party services we use, and social engineering.
		</p>

		<h2 class={heading}>Safe harbour</h2>
		<p class={body}>
			We won't take legal action against good-faith research that stays in scope, avoids other people's data and service disruption, and
			gives us time to fix the problem before you disclose it.
		</p>

		<h2 class={heading}>What happens next</h2>
		<p class={body}>
			We acknowledge your report within a few working days. We disclose with you within {DISCLOSURE_DAYS} days, or sooner once a fix ships.
		</p>

		<h2 class={heading}>Incidents</h2>
		<p class={body}>We publish a postmortem within {POSTMORTEM_DAYS} days of any incident that affects users.</p>
	</main>

	<SiteFooter />
</div>
