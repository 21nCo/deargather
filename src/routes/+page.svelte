<script lang="ts">
	import SkipLink, { MAIN_ID } from '#lib/ui/SkipLink.svelte';
	import '@fontsource/cormorant-garamond/400.css';
	import '@fontsource/cormorant-garamond/400-italic.css';
	import '@fontsource/cinzel/400.css';
	import '@fontsource-variable/inter';
	import { TEMPLATES } from '#lib/templates/registry.ts';
	import Button from '#lib/ui/Button.svelte';
	import BrandLockup from '#lib/ui/BrandLockup.svelte';
	import SiteFooter from '#lib/ui/SiteFooter.svelte';
	import { page } from '$app/state';
	import SignInIcon from 'phosphor-svelte/lib/SignInIcon';
	import ArrowRightIcon from 'phosphor-svelte/lib/ArrowRightIcon';
	import CalendarDotsIcon from 'phosphor-svelte/lib/CalendarDotsIcon';
	import TranslateIcon from 'phosphor-svelte/lib/TranslateIcon';
	import WhatsappLogoIcon from 'phosphor-svelte/lib/WhatsappLogoIcon';
	import UsersThreeIcon from 'phosphor-svelte/lib/UsersThreeIcon';
	import FilmSlateIcon from 'phosphor-svelte/lib/FilmSlateIcon';
	import FlowerLotusIcon from 'phosphor-svelte/lib/FlowerLotusIcon';
	import BankIcon from 'phosphor-svelte/lib/BankIcon';
	import MinusIcon from 'phosphor-svelte/lib/MinusIcon';
	import type { IconType } from '#lib/ui/icon.ts';

	const features: { icon: IconType; title: string; text: string }[] = [
		{ icon: CalendarDotsIcon, title: 'Every function', text: 'Haldi to reception, each with its time, venue and directions.' },
		{
			icon: TranslateIcon,
			title: 'Your languages',
			text: 'Write it in English, Hindi, Telugu, Tamil, Kannada, Malayalam, Marathi, Gujarati, Bengali or Punjabi; guests switch with a tap. Built-in buttons, headings and form labels are in English, Hindi and Telugu for now.'
		},
		{ icon: WhatsappLogoIcon, title: 'One link', text: 'Share on WhatsApp or as a QR code. No app for guests.' },
		{
			icon: UsersThreeIcon,
			title: 'RSVPs',
			text: 'Guests say which functions they will attend, with plus-ones and a meal choice; you see headcounts per function and download a CSV.'
		}
	];
	const templateIcons: Record<string, IconType> = {
		cinematic: FilmSlateIcon,
		floral: FlowerLotusIcon,
		traditional: BankIcon,
		minimal: MinusIcon
	};
	const description = 'Beautiful, interactive invitation websites for Indian weddings, engagements and other family celebrations.';
	const home = $derived(new URL('/', page.url.origin).href);
	const socialCard = $derived(new URL('/brand/social-card.png', page.url.origin).href);
</script>

<svelte:head>
	<title>DearGather</title>
	<meta name="description" content={description} />
	<link rel="canonical" href={home} />
	<meta property="og:type" content="website" />
	<meta property="og:site_name" content="DearGather" />
	<meta property="og:title" content="DearGather" />
	<meta property="og:description" content={description} />
	<meta property="og:url" content={home} />
	<!-- The brand version's social card (scripts/brand.mjs copies it into static/brand/). -->
	<meta property="og:image" content={socialCard} />
	<meta property="og:image:type" content="image/png" />
	<meta property="og:image:width" content="1200" />
	<meta property="og:image:height" content="630" />
	<meta property="og:image:alt" content="DearGather: invitations your family will open twice." />
	<meta name="twitter:card" content="summary_large_image" />
</svelte:head>

<div class="landing host min-h-svh bg-paper px-4 font-sans text-ink antialiased">
	<SkipLink />
	<header class="mx-auto flex h-16 max-w-5xl items-center justify-between">
		<BrandLockup height={20} />
		<Button href="/dashboard" size="sm" variant="ghost" icon={SignInIcon}>Sign in</Button>
	</header>

	<main id={MAIN_ID} tabindex="-1" class="focus:outline-none mx-auto max-w-5xl pb-20">
		<section class="pt-[10vh]">
			<h1 class="max-w-3xl font-serif text-5xl leading-[1.05] font-normal sm:text-6xl">Invitations your family will open twice.</h1>
			<p class="mt-5 max-w-xl text-lg text-muted">
				Beautiful invitation websites for Indian weddings, engagements and other family celebrations: every function, every venue, in your language,
				shared as one link.
			</p>
			<div class="mt-8 flex flex-wrap gap-3">
				<Button href="/dashboard" variant="primary" icon={ArrowRightIcon} iconEnd>Create an invitation</Button>
				<Button href="/sample-meera-weds-karthik">See a sample</Button>
			</div>
		</section>

		<section class="mt-20 grid gap-4 sm:grid-cols-2 lg:grid-cols-4" aria-label="What you get">
			{#each features as f (f.title)}
				{@const Icon = f.icon}
				<div class="rounded-2xl border border-line bg-card p-5">
					<span class="grid size-10 place-items-center rounded-full bg-accent/12 text-accent"><Icon size={20} /></span>
					<p class="mt-3 font-medium">{f.title}</p>
					<p class="mt-1 text-sm text-muted">{f.text}</p>
				</div>
			{/each}
		</section>

		<section class="mt-20" aria-labelledby="tpl">
			<h2 id="tpl" class="text-xs font-semibold tracking-[0.2em] text-muted uppercase">Templates</h2>
			<ul class="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
				{#each Object.values(TEMPLATES) as t (t.id)}
					{@const Icon = templateIcons[t.id] ?? MinusIcon}
					<li>
						{#if t.component}
							<a
								href={t.id === 'cinematic' ? '/sample-meera-weds-karthik' : `/sample-meera-weds-karthik-${t.id}`}
								class="group block h-full rounded-2xl border border-line bg-card p-5 no-underline transition hover:border-accent/60"
							>
								<div class="flex items-center justify-between">
									<Icon size={22} class="text-accent" />
									<span class="flex items-center gap-1 text-xs text-muted group-hover:text-accent">See sample <ArrowRightIcon size={12} /></span>
								</div>
								<p class="mt-3 font-serif text-2xl text-ink">{t.name}</p>
								<p class="mt-1 text-sm text-muted">{t.tagline}</p>
							</a>
						{:else}
							<div class="h-full rounded-2xl border border-line p-5 opacity-60">
								<div class="flex items-center justify-between">
									<Icon size={22} class="text-accent" />
									<span class="rounded-full bg-line/60 px-2 py-0.5 text-xs text-muted">Coming soon</span>
								</div>
								<p class="mt-3 font-serif text-2xl">{t.name}</p>
								<p class="mt-1 text-sm text-muted">{t.tagline}</p>
							</div>
						{/if}
					</li>
				{/each}
			</ul>
		</section>
	</main>

	<SiteFooter />
</div>
