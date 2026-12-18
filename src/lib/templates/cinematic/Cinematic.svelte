<script lang="ts">
	import { responsiveImage } from '../shared/responsive.ts';
	import { themeStyle } from '../theme-vars.ts';
	import { isDarkColor } from '#lib/invitation/theme.ts';
	import { formatBlessings } from '../shared/blessings.ts';
	import '@fontsource/cinzel/400.css';
	import '@fontsource/cinzel/600.css';
	import '@fontsource/cormorant-garamond/400.css';
	import '@fontsource/cormorant-garamond/500.css';
	import '@fontsource/cormorant-garamond/400-italic.css';
	import '@fontsource/pinyon-script/400.css';
	import '@fontsource/noto-serif-telugu/400.css';
	import '@fontsource/noto-serif-telugu/600.css';
	import '@fontsource/noto-serif-devanagari/400.css';
	import '@fontsource/noto-serif-devanagari/600.css';

	import Gate from './Gate.svelte';
	import GuestOpening, { focusOpeningHeading, openingHeadingNeedsScroll } from '#lib/invitation/components/GuestOpening.svelte';
	import CalendarMenu from '#lib/invitation/components/CalendarMenu.svelte';
	import EventTime from '#lib/invitation/components/EventTime.svelte';
	import DirectionsMenu from '#lib/invitation/components/DirectionsMenu.svelte';
	import Rsvp from '#lib/invitation/components/Rsvp.svelte';
	import Lightbox from '#lib/invitation/components/Lightbox.svelte';
	import { tick } from "svelte";
	import PhoneIcon from 'phosphor-svelte/lib/PhoneIcon';
	import { motionDisabled, reveal } from "#lib/invitation/motion.ts";
	import { ui } from '#lib/invitation/i18n.ts';
	import { eventStart, formatEventDate } from '#lib/invitation/time.ts';
	import { InvitationView, MusicPlayer, focal, pad, telHref } from '../shared/view.svelte.ts';
	import type { TemplateProps } from '../types';

	let props: TemplateProps = $props();
	const design = $derived(props.design);
	const lang = $derived(props.lang);
	const slug = $derived(props.slug);
	// The host can turn the opening screen off in their theme.
	const skipGate = $derived((props.skipGate ?? false) || props.design.theme?.opening === 'none');
	const hideLanguageSwitch = $derived(props.hideLanguageSwitch ?? false);
	// A light theme swaps the dark photo fades and shadows for ones in its own background colour.
	const tone = $derived(design.theme?.colors && !isDarkColor(design.theme.colors.background) ? 'light' : undefined);

	const view = new InvitationView(() => props);
	const c = $derived(view.c);
	const t = view.t;
	const blessings = $derived(formatBlessings(t(c.families?.blessings)));
	const loc = $derived(view.loc);
	const tz = $derived(view.tz);
	const p1 = $derived(view.p1);
	const p2 = $derived(view.p2);
	const name1 = $derived(view.name1);
	const name2 = $derived(view.name2);
	const monogram = $derived(view.monogram);
	const invocation = $derived(view.invocation);
	const events = $derived(view.events);
	const main = $derived(view.main);
	const venues = $derived(view.venues);
	const countdown = view.countdown;
	const phase = $derived(view.phase);
	const cdEvent = $derived(view.cdEvent);
	const city = $derived(view.city);
	const occasionLine = $derived(view.occasionLine);

	const dateStamp = $derived(
		new Intl.DateTimeFormat(loc === 'en-US' ? loc : 'en-GB', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: tz })
			.format(eventStart(main, tz))
			.replaceAll('/', ' · ')
	);
	const ring = $derived(
		`${[name1, name2].filter(Boolean).join(' · ')} · ${dateStamp} · `.toUpperCase().repeat(2)
	);

	// Gate + music
	let opened = $state(false);
	const music = new MusicPlayer();

	let rootEl = $state<HTMLElement>();
	let namesEl = $state<HTMLElement>();

	async function onOpen() {
		const scroll = openingHeadingNeedsScroll(namesEl);
		opened = true;
		if (c.music && !scroll) music.play();
		await tick();
		focusOpeningHeading(namesEl, scroll);
	}
	$effect(() => {
		if (skipGate) opened = true;
	});

	let armed = $state(false);
	// Hide hero text for its entrance only when JS runs and motion is allowed.
	$effect(() => {
		// Without a gate the hero is already on screen when the page loads: never hide it again.
		armed = !skipGate && !motionDisabled(rootEl);
	});
	// While the gate is up, everything behind it is inert (no focus, no screen reader).
	let mounted = $state(false);
	$effect(() => {
		mounted = true;
	});
	const locked = $derived(mounted && !opened && !skipGate);

	let lightbox = $state<number | null>(null);

</script>

<div
	class="cin"
	bind:this={rootEl}
	class:opened
	class:armed
	data-motion={design.animations === 'none' ? 'none' : undefined}
	data-palette={design.palette ?? 'noir'}
	data-tone={tone}
	style={themeStyle(design)}
	data-ornaments={props.design.theme?.ornaments ?? 'full'}
	{lang}
>
	{#if !skipGate}
		<Gate
			{lang}
			{monogram}
			{ring}
			invocation={invocation}
			line={t(c.gateLine)}
			onopen={onOpen}
		/>
	{/if}

	{#if c.music}
		<audio bind:this={music.audio} src={c.music.src} loop preload="none" onpause={() => (music.playing = false)} onplay={() => (music.playing = true)}></audio>
	{/if}

	<div class="grain" aria-hidden="true"></div>

	<GuestOpening {lang} languages={hideLanguageSwitch ? [] : c.languages.available} music={c.music ? music : undefined} {locked}>

		<!-- HERO -->
		<header class="hero" inert={locked}>
			{#if c.cover}
				<div class="hero-media">
					<img {...responsiveImage(c.cover.src, { width: '100vw', height: 'max(100svh, 560px)', zoom: 1.14 })} src={c.cover.src} alt={c.cover.alt ?? ''} style:object-position={focal(c.cover)} fetchpriority="high" />
				</div>
			{/if}
			<div class="hero-shade" aria-hidden="true"></div>
			<div class="bar top" aria-hidden="true">
				<span>{t(c.families?.invitedBy) || t(c.gateLine)}</span>
			</div>
			<div class="hero-copy">
				{#if invocation}<p class="invocation seq-1">{invocation}</p>{/if}
				{#if view.hasNames}
					<p class="kicker seq-2">{occasionLine}</p>
					<h1 class="names" tabindex="-1" bind:this={namesEl}>
						{#if name1}<span class="name seq-3">{name1}</span>{/if}
						{#if name2}
							{#if name1}<span class="amp seq-4" aria-label={ui('and', lang)}>&amp;</span>{/if}
							<span class="name seq-5">{name2}</span>
						{/if}
					</h1>
				{:else}
					<h1 class="kicker seq-2" tabindex="-1" bind:this={namesEl}>{occasionLine}</h1>
				{/if}
				<p class="stamp seq-6">{dateStamp}{#if city}<span class="dot">·</span>{city}{/if}</p>
			</div>
			<div class="bar bottom" aria-hidden="true">
				<span class="scroll">{ui('scroll', lang)}</span>
			</div>
		</header>
	</GuestOpening>

	<main inert={locked}>
		<!-- WELCOME + FAMILIES -->
		{#if t(c.welcome) || blessings}
			<section class="sec welcome">
				{@render Ornament()}
				{#if t(c.welcome)}<p class="lede" use:reveal>{t(c.welcome)}</p>{/if}
				{#if blessings}
					<div class="blessings" use:reveal>
						<p class="label">{ui('withBlessings', lang)}</p>
						<p>{blessings}</p>
					</div>
				{/if}
			</section>
		{/if}

		<!-- COUPLE -->
		<section class="sec couple" aria-labelledby="cin-couple">
			<h2 id="cin-couple" class="title" use:reveal>{view.peopleHeading}</h2>
			<div class="pair">
				{#each [p1, p2].filter((p) => !!p) as person, i (i)}
					<article class="person" use:reveal={{ delay: i * 120 }}>
						{#if person.photo}
							<div class="arch">
								<img {...responsiveImage(person.photo.src, { width: 'min(72vw, 19rem)', boxAspect: 3 / 4.2 })} src={person.photo.src} alt={person.photo.alt ?? t(person.name)} style:object-position={focal(person.photo)} loading="lazy" />
							</div>
						{/if}
						<h3 class="person-name">{t(person.fullName) || t(person.name)}</h3>
						{#if t(person.parents)}<p class="parents">{t(person.parents)}</p>{/if}
						{#if t(person.bio)}<p class="bio">{t(person.bio)}</p>{/if}
					</article>
					{#if i === 0 && p2}
						<div class="pair-amp" aria-hidden="true">&amp;</div>
					{/if}
				{/each}
			</div>
		</section>

		<!-- STORY -->
		{#if c.story.length}
			<section class="sec story" aria-labelledby="cin-story">
				<h2 id="cin-story" class="title" use:reveal>{ui('ourStory', lang)}</h2>
				<div class="reel" use:reveal>
					<ol class="strip">
						{#each c.story as chapter, i (i)}
							<li class="frame">
								<span class="frame-no">{pad(i + 1)}</span>
								{#if t(chapter.when)}<p class="when">{t(chapter.when)}</p>{/if}
								<h3>{t(chapter.title)}</h3>
								{#if t(chapter.body)}<p>{t(chapter.body)}</p>{/if}
							</li>
						{/each}
					</ol>
				</div>
			</section>
		{/if}

		<!-- COUNTDOWN -->
		<section class="countdown" aria-label={ui('countdown', lang)}>
			{#if c.gallery[0] || c.cover}
				{@const bg = c.gallery.find((g) => g.src !== c.cover?.src) ?? c.cover}
				<img class="cd-bg" {...responsiveImage(bg?.src, { width: '100vw', height: '40rem' })} src={bg?.src} alt="" loading="lazy" style:object-position={focal(bg)} />
			{/if}
			<div class="cd-inner" use:reveal>
				{#if phase === "before"}<p class="label">{ui("countdown", lang)}</p>{/if}
				<p class="cd-event">{t(cdEvent.name)}</p>
				<p class="cd-date">{formatEventDate(cdEvent, tz, loc)}</p>
				{#if phase === "today"}
					<p class="cd-today">{ui("itsToday", lang)}</p>
				{:else if phase === "after"}
					<p class="cd-today">{ui("celebrated", lang)}</p>
				{:else}
					<div class="cd-grid" aria-live="off">
						{#each [['days', countdown.parts?.days], ['hours', countdown.parts?.hours], ['minutes', countdown.parts?.minutes], ['seconds', countdown.parts?.seconds]] as const as [k, v] (k)}
							<div class="cd-cell">
								<span class="cd-num">{v == null ? '--' : pad(v)}</span>
								<span class="cd-label">{ui(k, lang)}</span>
							</div>
						{/each}
					</div>
				{/if}
			</div>
		</section>

		<!-- EVENTS -->
		<section class="sec events" aria-labelledby="cin-events">
			<h2 id="cin-events" class="title" use:reveal>{ui('programme', lang)}</h2>
			<ol class="scenes">
				{#each events as e, i (e.id)}
					{@const v = e.venueId ? venues.get(e.venueId) : undefined}
					<li class="scene" use:reveal>
						<div class="scene-no" aria-hidden="true">{pad(i + 1)}</div>
						<div class="scene-body">
							<p class="label">{ui('scene', lang)} {pad(i + 1)}</p>
							<h3>{t(e.name)}</h3>
							<p class="when">
								<span>{formatEventDate(e, tz, loc)}</span>
								<span class="time"><EventTime event={e} venueZone={tz} {lang} region={c.region} /></span>
							</p>
							{#if t(e.description)}<p class="desc">{t(e.description)}</p>{/if}
							{#if v}
								<div class="venue">
									<p class="venue-name">{t(v.name)}</p>
									<p class="venue-addr">{t(v.address)}</p>
									{#if t(v.notes)}<p class="venue-notes">{t(v.notes)}</p>{/if}
								</div>
							{/if}
							{#if t(e.dressCode)}
								<p class="dress"><span>{ui('dressCode', lang)}</span> {t(e.dressCode)}</p>
							{/if}
							<div class="actions">
								{#if v}
									<DirectionsMenu {lang} class="btn" name={t(v.name)} address={t(v.address)} mapsUrl={v.mapsUrl} />
								{/if}
								<CalendarMenu
									{lang}
									class="btn ghost"
									filename="{slug}-{e.id}"
									entry={view.calendar(e)}
								/>
							</div>
						</div>
					</li>
				{/each}
			</ol>
		</section>

		<!-- GALLERY -->
		{#if c.gallery.length}
			<section class="sec gallery" aria-labelledby="cin-gallery">
				<h2 id="cin-gallery" class="title" use:reveal>{ui('gallery', lang)}</h2>
				<div class="grid">
					{#each c.gallery as g, i (g.src + i)}
						<button type="button" class="tile" class:wide={i % 5 === 0} aria-label={g.alt ? `${ui('viewPhoto', lang)} ${i + 1}: ${g.alt}` : `${ui('viewPhoto', lang)} ${i + 1}`} onclick={() => (lightbox = i)} use:reveal={{ delay: (i % 3) * 80 }}>
							<img {...responsiveImage(g.src)} src={g.src} alt={g.alt ?? ''} loading="lazy" style:object-position={focal(g)} />
						</button>
					{/each}
				</div>
			</section>
		{/if}

		<!-- RSVP -->
		{#if c.rsvp.enabled}
			<section class="sec rsvp" aria-labelledby="cin-rsvp">
				<h2 id="cin-rsvp" class="title" use:reveal>{ui('rsvpTitle', lang)}</h2>
				<Rsvp content={c} {lang} slug={view.slug} siteKey={props.rsvp?.siteKey} preview={props.rsvp?.preview ?? true} headingId="cin-rsvp" />
			</section>
		{/if}

		<!-- CLOSING -->
		<footer class="sec closing">
			{@render Ornament()}
			{#if t(c.closing?.quote)}<p class="quote" use:reveal>{t(c.closing?.quote)}</p>{/if}
			<div class="seal" use:reveal aria-hidden="true">{monogram}</div>
			{#if t(c.closing?.signoff)}<p class="signoff" use:reveal>{ui('thankYou', lang)}, <span>{t(c.closing?.signoff)}</span></p>{/if}
			{#if t(c.families?.invitedBy)}<p class="invited-by">{t(c.families?.invitedBy)}</p>{/if}
			{#if c.contacts.length}
				<div class="contacts">
					<p class="label">{ui('contact', lang)}</p>
					<ul>
						{#each c.contacts as ct, ci (ci)}
							<li>
								<span>{ct.name}{#if ct.role}<small> · {ct.role}</small>{/if}</span>
								<a href={telHref(ct.phone)}><PhoneIcon size={14} /> {ct.phone}</a>
							</li>
						{/each}
					</ul>
				</div>
			{/if}
			{#if c.music?.credit}<p class="credit">♪ {c.music.title ? `${c.music.title} — ` : ''}{c.music.credit}</p>{/if}
			<a class="made" href="/" data-sveltekit-reload>{ui('madeWith', lang)}</a>
			{@render props.manageRsvp?.()}
		</footer>
	</main>

	{#if c.gallery.length}
		<Lightbox images={c.gallery} bind:index={lightbox} {lang} />
	{/if}
</div>

{#snippet Ornament()}
	<svg class="ornament" viewBox="0 0 240 24" aria-hidden="true" use:reveal>
		<path d="M0 12 H96" stroke="currentColor" stroke-width="0.8" />
		<path d="M144 12 H240" stroke="currentColor" stroke-width="0.8" />
		<path d="M120 2 L130 12 L120 22 L110 12Z" fill="none" stroke="currentColor" stroke-width="1" />
		<circle cx="120" cy="12" r="2.4" fill="currentColor" />
		<circle cx="102" cy="12" r="1.6" fill="currentColor" />
		<circle cx="138" cy="12" r="1.6" fill="currentColor" />
	</svg>
{/snippet}

<style>
	/* ---------- tokens ---------- */
	.cin {
		--cin-bg: #0c0a09;
		--cin-bg-2: #15100d;
		--cin-ink: #f3e9d7;
		--cin-muted: #b9a88d;
		--cin-gold: #c9a35f;
		--cin-gold-2: #f0d9a4;
		--cin-on-gold: #1a120b;
		--cin-line: rgb(201 163 95 / 0.35);
		--cin-display: var(--inv-bengali-first,) 'Cinzel', 'Noto Serif Telugu', 'Noto Serif Devanagari', 'Noto Serif Bengali Script', serif;
		--cin-body: var(--inv-bengali-first,) 'Cormorant Garamond', 'Noto Serif Telugu', 'Noto Serif Devanagari', 'Noto Serif Bengali Script', Georgia, serif;
		--cin-script: var(--inv-bengali-first,) 'Pinyon Script', 'Cormorant Garamond', 'Noto Serif Bengali Script', cursive;

		/* consumed by shared components */
		--inv-ink: var(--cin-ink);
		--inv-error: #ff9d8f;
		--inv-hover: rgb(240 217 164 / 0.1);
		--inv-muted: var(--cin-muted);
		--inv-accent: var(--cin-gold-2);
		--inv-on-accent: var(--cin-on-gold);
		--inv-line: var(--cin-line);
		--inv-chip-bg: rgb(12 10 9 / 0.55);
		--inv-menu-bg: #17110d;

		position: relative;
		min-height: 100svh;
		background: var(--cin-bg);
		color: var(--cin-ink);
		font-family: var(--cin-body);
		font-size: 1.125rem;
		line-height: 1.6;
		overflow-x: clip;
	}
	.cin[data-palette='maroon'] {
		--cin-bg: #140607;
		--cin-bg-2: #220b0d;
		--cin-gold: #d0a457;
	}
	.cin[data-palette='midnight'] {
		--cin-bg: #070b14;
		--cin-bg-2: #0d1424;
		--cin-gold: #c8b07a;
		--cin-gold-2: #ece0bf;
	}
	/* Light themes: the photo fades into the page colour and dark text gets a soft light halo. */
	.cin[data-tone='light'] .hero-shade {
		background:
			linear-gradient(
				180deg,
				color-mix(in srgb, var(--cin-bg) 55%, transparent) 0%,
				color-mix(in srgb, var(--cin-bg) 5%, transparent) 26%,
				color-mix(in srgb, var(--cin-bg) 60%, transparent) 42%,
				color-mix(in srgb, var(--cin-bg) 90%, transparent) 60%,
				color-mix(in srgb, var(--cin-bg) 97%, transparent) 80%,
				var(--cin-bg) 100%
			);
	}
	.cin[data-tone='light'] .hero-copy {
		text-shadow: 0 0 2px var(--cin-bg), 0 0 18px var(--cin-bg);
	}
	.cin[data-tone='light'] .name {
		text-shadow: 0 0 24px var(--cin-bg);
	}
	/*
	 * Text over photos sits on its own backing in the page colour, so it reads at the page's own
	 * contrast whatever the photo shows.
	 */
	.cin[data-tone='light'] .hero-copy,
	.cin[data-tone='light'] .cd-inner {
		position: relative;
		z-index: 0;
		/* An opaque core under the text; the blurred ::before only feathers the edges outside it. */
		background: var(--cin-bg);
	}
	/* Keep the countdown's backing to the width of its text, so the photo shows around it. */
	.cin[data-tone='light'] .cd-inner {
		max-width: 36rem;
		margin-inline: auto;
	}
	.cin[data-tone='light'] .hero-copy::before,
	.cin[data-tone='light'] .cd-inner::before {
		content: '';
		position: absolute;
		inset: -2.5rem;
		z-index: -1;
		border-radius: 3rem;
		background: var(--cin-bg);
		filter: blur(18px);
		pointer-events: none;
	}
	.cin[data-tone='light'] .frame-no {
		-webkit-text-stroke-color: var(--cin-gold);
	}
	.cin[data-tone='light'] .made {
		opacity: 1;
	}
	/* Form fields: a border that meets 3:1 on the light page (the hairline colour is too faint). */
	.cin[data-tone='light'] :global(:is(input:not([type='radio']), select, textarea)) {
		border-color: var(--cin-muted);
	}
	/* Unselected RSVP choices have the page's fill, so their border marks them (the chosen one is filled). */
	.cin[data-tone='light'] :global(.inv-rsvp-choice label:not(.on)) {
		border-color: var(--cin-muted);
	}
	.cin[data-tone='light'] :global(:is(input, textarea)::placeholder) {
		color: var(--cin-muted);
		opacity: 1;
	}
	.cin[data-tone='light'] .countdown::before {
		background: linear-gradient(
			180deg,
			var(--cin-bg) 0%,
			color-mix(in srgb, var(--cin-bg) 85%, transparent) 25%,
			color-mix(in srgb, var(--cin-bg) 85%, transparent) 75%,
			var(--cin-bg) 100%
		);
	}
	.cin[data-tone='light'] .arch {
		box-shadow: 0 30px 60px rgb(0 0 0 / 0.16);
	}
	.cin[data-tone='light'] .arch::after {
		border-color: rgb(255 255 255 / 0.7);
	}
	/* Grain sits above the text: on a light page even faint grain costs contrast. */
	.cin[data-tone='light'] .grain {
		display: none;
	}
	.cin:lang(te),
	.cin:lang(hi) {
		font-size: 1.05rem;
		line-height: 1.8;
	}

	/* Indic scripts: tracking breaks conjuncts, and there is no case to transform. */
	.cin:not(:lang(en), :lang(es)) :global(*) {
		letter-spacing: 0 !important;
	}

	/* ---------- reveal ---------- */
	.cin :global([data-reveal='pending']) {
		opacity: 0;
		transform: translateY(26px);
	}
	.cin :global([data-reveal='in']) {
		opacity: 1;
		transform: none;
		transition:
			opacity 1s ease var(--reveal-delay, 0ms),
			transform 1.1s cubic-bezier(0.2, 0.7, 0.2, 1) var(--reveal-delay, 0ms);
	}

	.grain {
		position: fixed;
		inset: -50%;
		z-index: 40;
		pointer-events: none;
		opacity: 0.07;
		background-image: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>");
		animation: grain 1.2s steps(6) infinite;
	}
	@keyframes grain {
		0% { transform: translate(0, 0); }
		20% { transform: translate(-3%, 2%); }
		40% { transform: translate(2%, -3%); }
		60% { transform: translate(-2%, -1%); }
		80% { transform: translate(3%, 3%); }
		100% { transform: translate(0, 0); }
	}


	/* ---------- hero ---------- */
	.hero {
		position: relative;
		height: var(--guest-hero-height, 100svh);
		min-height: var(--guest-hero-min-height, 560px);
		display: grid;
		place-items: end center;
		overflow: hidden;
		isolation: isolate;
	}
	.hero-media {
		position: absolute;
		inset: 0;
		z-index: -2;
	}
	.hero-media img {
		width: 100%;
		height: 100%;
		object-fit: cover;
		transform: scale(1.14);
	}
	.opened .hero-media img {
		animation: kenburns 16s cubic-bezier(0.25, 0.6, 0.3, 1) forwards;
	}
	@keyframes kenburns {
		from { transform: scale(1.14) translateY(1.5%); }
		to { transform: scale(1.02) translateY(0); }
	}
	.hero-shade {
		position: absolute;
		inset: 0;
		z-index: -1;
		background:
			linear-gradient(180deg, rgb(8 6 5 / 0.55) 0%, rgb(8 6 5 / 0.05) 30%, rgb(8 6 5 / 0.35) 45%, rgb(8 6 5 / 0.82) 66%, rgb(8 6 5 / 0.96) 88%, var(--cin-bg) 100%),
			radial-gradient(130% 80% at 50% 45%, transparent 50%, rgb(0 0 0 / 0.55) 100%);
	}
	.bar {
		position: absolute;
		left: 0;
		right: 0;
		height: 11svh;
		background: var(--cin-bar, #000);
		display: grid;
		place-items: center;
		font-family: var(--cin-display);
		font-size: 0.62rem;
		letter-spacing: 0.32em;
		text-transform: uppercase;
		color: var(--cin-muted);
		padding: 0 4.5rem;
		text-align: center;
		transition: height 2.4s cubic-bezier(0.7, 0, 0.2, 1) 0.6s;
	}
	.bar.top {
		top: 0;
		align-content: end;
		padding-bottom: 0.9rem;
	}
	.bar.bottom {
		bottom: 0;
		height: 0;
		overflow: hidden;
	}
	.opened .bar.top {
		height: 7svh;
	}
	@media (max-width: 640px) {
		.bar.top span {
			display: none;
		}
	}
	.bar span {
		opacity: 0;
		transition: opacity 1.2s ease 1.6s;
	}
	.opened .bar span {
		opacity: 1;
	}
	.hero-copy {
		position: relative;
		text-align: center;
		text-wrap: balance;
		text-shadow: 0 1px 2px rgb(0 0 0 / 0.6), 0 2px 18px rgb(0 0 0 / 0.75);
		padding: 0 1.25rem var(--guest-hero-copy-bottom, 15svh);
		max-width: 46rem;
	}
	.armed .hero-copy > * {
		opacity: 0;
		transform: translateY(18px);
		filter: blur(6px);
	}
	.opened .hero-copy > *,
	.opened .names > * {
		animation: rise 1.4s cubic-bezier(0.2, 0.7, 0.2, 1) forwards;
	}
	.opened .seq-1 { animation-delay: 0.9s; }
	.opened .seq-2 { animation-delay: 1.15s; }
	.opened .names { animation-delay: 1.3s; }
	.opened .seq-3 { animation-delay: 1.4s; }
	.opened .seq-4 { animation-delay: 1.75s; }
	.opened .seq-5 { animation-delay: 2s; }
	.opened .seq-6 { animation-delay: 2.4s; }
	@keyframes rise {
		to {
			opacity: 1;
			transform: none;
			filter: none;
		}
	}
	.invocation {
		color: var(--cin-gold-2);
		font-size: 0.95rem;
		letter-spacing: 0.05em;
		margin-bottom: 1rem;
	}
	.kicker {
		font-family: var(--cin-display);
		font-size: 0.68rem;
		letter-spacing: 0.36em;
		text-transform: uppercase;
		color: var(--cin-gold-2);
		margin-bottom: 1rem;
	}
	@media (max-width: 480px) {
		.kicker {
			letter-spacing: 0.2em;
			font-size: 0.62rem;
		}
	}
	.names {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 0;
		font-weight: 400;
	}
	.armed .names > * {
		opacity: 0;
		transform: translateY(18px);
		filter: blur(6px);
	}
	.name {
		font-family: var(--cin-display);
		font-size: clamp(2.6rem, 11vw, 5.6rem);
		letter-spacing: 0.1em;
		line-height: 1.05;
		text-transform: uppercase;
		text-shadow: 0 4px 30px rgb(0 0 0 / 0.6);
	}
	.amp {
		font-family: var(--cin-body);
		font-style: italic;
		font-weight: 400;
		font-size: clamp(2.6rem, 10vw, 4.4rem);
		color: var(--cin-gold-2);
		line-height: 0.9;
		margin: 0.15em 0;
	}
	.stamp {
		margin-top: 1.4rem;
		font-family: var(--cin-display);
		font-size: 0.8rem;
		letter-spacing: 0.3em;
		color: var(--cin-muted);
		text-transform: uppercase;
	}
	.dot {
		margin: 0 0.6em;
		color: var(--cin-gold);
	}
	.scroll {
		display: none;
	}

	/* ---------- sections ---------- */
	main {
		position: relative;
	}
	.sec {
		padding: clamp(4.5rem, 12vw, 8rem) 1.25rem;
		max-width: 68rem;
		margin: 0 auto;
		text-align: center;
	}
	.title {
		font-family: var(--cin-display);
		font-weight: 400;
		font-size: clamp(1.6rem, 6vw, 2.6rem);
		letter-spacing: 0.16em;
		text-transform: uppercase;
		margin-bottom: clamp(2.5rem, 7vw, 4rem);
		color: var(--cin-ink);
	}
	.title::after {
		content: '';
		display: block;
		width: 3.5rem;
		height: 1px;
		margin: 1.1rem auto 0;
		background: var(--cin-gold);
	}
	.label {
		font-family: var(--cin-display);
		font-size: 0.68rem;
		letter-spacing: 0.32em;
		text-transform: uppercase;
		color: var(--cin-gold);
	}
	.ornament {
		display: block;
		width: min(15rem, 70%);
		margin: 0 auto 2.5rem;
		color: var(--cin-gold);
	}

	.welcome .lede {
		font-size: clamp(1.35rem, 4.6vw, 1.9rem);
		font-style: italic;
		line-height: 1.5;
		max-width: 36rem;
		margin: 0 auto;
	}
	.blessings {
		margin: 3rem auto 0;
		max-width: 34rem;
		color: var(--cin-muted);
	}
	.blessings .label {
		margin-bottom: 0.6rem;
	}

	/* couple */
	.pair {
		display: grid;
		gap: 3rem;
		align-items: start;
	}
	.pair-amp {
		font-family: var(--cin-body);
		font-style: italic;
		font-size: 4rem;
		color: var(--cin-gold);
		line-height: 1;
	}
	@media (min-width: 760px) {
		.pair {
			grid-template-columns: 1fr auto 1fr;
			gap: 2.5rem;
		}
		.pair-amp {
			align-self: center;
			margin-top: -6rem;
		}
	}
	.person {
		display: flex;
		flex-direction: column;
		align-items: center;
	}
	.arch {
		position: relative;
		width: min(72vw, 19rem);
		aspect-ratio: 3 / 4.2;
		border-radius: 999px 999px 0.5rem 0.5rem;
		overflow: hidden;
		margin-bottom: 1.8rem;
		box-shadow: 0 30px 60px rgb(0 0 0 / 0.5);
	}
	.arch::after {
		content: '';
		position: absolute;
		inset: 8px;
		border: 1px solid rgb(240 217 164 / 0.55);
		border-radius: 999px 999px 0.25rem 0.25rem;
		pointer-events: none;
	}
	.arch img {
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
	.person-name {
		font-family: var(--cin-display);
		font-weight: 400;
		font-size: clamp(1.4rem, 5vw, 1.8rem);
		letter-spacing: 0.1em;
		text-transform: uppercase;
	}
	.parents {
		margin-top: 0.4rem;
		font-style: italic;
		color: var(--cin-gold-2);
	}
	.bio {
		margin-top: 0.9rem;
		max-width: 22rem;
		color: var(--cin-muted);
	}

	/* story: film strip */
	.reel {
		margin: 0 -1.25rem;
	}
	.strip {
		--hole: var(--cin-hole, rgb(0 0 0 / 0.9));
		display: flex;
		gap: 1rem;
		overflow-x: auto;
		scroll-snap-type: x mandatory;
		padding: 2.2rem 1.25rem;
		list-style: none;
		background:
			radial-gradient(circle at 50% 50%, var(--hole) 0 4px, transparent 4.5px) 0 0.6rem / 22px 22px repeat-x,
			radial-gradient(circle at 50% 50%, var(--hole) 0 4px, transparent 4.5px) 0 calc(100% - 0.6rem) / 22px 22px repeat-x,
			var(--cin-strip, #1d1612);
		border-block: 1px solid var(--cin-line);
		scrollbar-width: none;
	}
	.strip::-webkit-scrollbar {
		display: none;
	}
	.frame {
		position: relative;
		flex: 0 0 min(80vw, 21rem);
		scroll-snap-align: center;
		text-align: left;
		padding: 1.8rem 1.5rem 1.6rem;
		background: var(--cin-frame, linear-gradient(160deg, #2a201a, #15100d));
		border: 1px solid var(--cin-line);
		border-radius: var(--inv-card-radius, 4px);
	}
	.frame-no {
		position: absolute;
		top: 0.9rem;
		right: 1.1rem;
		font-family: var(--cin-display);
		font-size: 2.2rem;
		line-height: 1;
		color: transparent;
		-webkit-text-stroke: 1px rgb(201 163 95 / 0.5);
	}
	.frame .when {
		font-family: var(--cin-display);
		font-size: 0.66rem;
		letter-spacing: 0.28em;
		text-transform: uppercase;
		color: var(--cin-gold);
	}
	.frame h3 {
		font-size: 1.6rem;
		font-weight: 500;
		margin: 0.4rem 0 0.6rem;
		padding-right: 2.5rem;
		line-height: 1.2;
	}
	.frame p {
		color: var(--cin-muted);
	}

	/* countdown */
	.countdown {
		position: relative;
		isolation: isolate;
		padding: clamp(5rem, 14vw, 9rem) 1.25rem;
		text-align: center;
		overflow: hidden;
	}
	.cd-bg {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		object-fit: cover;
		z-index: -2;
		filter: saturate(0.7);
	}
	.countdown::before {
		content: '';
		position: absolute;
		inset: 0;
		z-index: -1;
		background: linear-gradient(180deg, var(--cin-bg) 0%, rgb(12 10 9 / 0.78) 25%, rgb(12 10 9 / 0.78) 75%, var(--cin-bg) 100%);
	}
	.cd-event {
		font-family: var(--cin-display);
		font-size: clamp(1.5rem, 5.5vw, 2.4rem);
		letter-spacing: 0.1em;
		margin-top: 0.8rem;
	}
	.cd-date {
		font-style: italic;
		color: var(--cin-gold-2);
	}
	.cd-grid {
		display: grid;
		grid-template-columns: repeat(4, minmax(0, 1fr));
		max-width: 34rem;
		margin: 2.4rem auto 0;
	}
	.cd-cell {
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
	}
	.cd-cell + .cd-cell {
		border-left: 1px solid var(--cin-line);
	}
	.cd-num {
		font-family: var(--cin-display);
		font-size: clamp(2rem, 9vw, 3.6rem);
		line-height: 1;
		font-variant-numeric: tabular-nums;
	}
	.cd-label {
		font-size: 0.7rem;
		letter-spacing: 0.24em;
		text-transform: uppercase;
		color: var(--cin-muted);
	}
	.cd-today {
		margin-top: 2rem;
		font-family: var(--cin-script);
		font-size: 2.6rem;
		color: var(--cin-gold-2);
	}

	/* events */
	.scenes {
		list-style: none;
		display: grid;
		gap: 1.5rem;
		max-width: 44rem;
		margin: 0 auto;
		text-align: left;
	}
	.scene {
		position: relative;
		display: grid;
		grid-template-columns: auto 1fr;
		gap: 1.1rem;
		padding: 1.8rem 1.4rem;
		border: 1px solid var(--cin-line);
		border-radius: var(--inv-card-radius, 6px);
		background: linear-gradient(170deg, rgb(255 255 255 / 0.035), transparent 60%), var(--cin-bg-2);
	}
	.scene-no {
		font-family: var(--cin-display);
		font-size: clamp(2.6rem, 10vw, 3.6rem);
		line-height: 0.9;
		color: transparent;
		-webkit-text-stroke: 1px var(--cin-gold);
	}
	.scene h3 {
		font-family: var(--cin-display);
		font-weight: 400;
		font-size: clamp(1.3rem, 5vw, 1.7rem);
		letter-spacing: 0.06em;
		margin: 0.35rem 0 0.4rem;
		line-height: 1.2;
	}
	.scene .when {
		display: flex;
		flex-wrap: wrap;
		gap: 0.2rem 0.9rem;
		color: var(--cin-gold-2);
	}
	.scene .time {
		color: var(--cin-ink);
	}
	.desc {
		margin-top: 0.7rem;
		font-style: italic;
		color: var(--cin-muted);
	}
	.venue {
		margin-top: 1.1rem;
		padding-left: 0.9rem;
		border-left: 1px solid var(--cin-gold);
	}
	.venue-name {
		font-weight: 500;
		font-size: 1.15rem;
	}
	.venue-addr,
	.venue-notes {
		color: var(--cin-muted);
		font-size: 1rem;
	}
	.dress {
		margin-top: 0.9rem;
		font-size: 1rem;
	}
	.dress span {
		font-family: var(--cin-display);
		font-size: 0.62rem;
		letter-spacing: 0.26em;
		text-transform: uppercase;
		color: var(--cin-gold);
		margin-right: 0.4rem;
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-start;
		gap: 0.6rem;
		margin-top: 1.3rem;
	}
	.actions :global(.btn) {
		display: inline-flex;
		align-items: center;
		gap: 0.45rem;
		padding: 0.6rem 1.1rem;
		border-radius: var(--inv-button-radius, 999px);
		font-family: var(--cin-display);
		font-size: 0.66rem;
		letter-spacing: 0.2em;
		text-transform: uppercase;
		text-decoration: none;
		cursor: pointer;
		background: linear-gradient(135deg, var(--cin-gold-2), var(--cin-gold));
		color: var(--cin-on-gold);
		border: 1px solid transparent;
	}
	.actions :global(.btn.ghost) {
		background: transparent;
		color: var(--cin-gold-2);
		border-color: var(--cin-line);
	}

	/* gallery */
	.grid {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		grid-auto-rows: 42vw;
		gap: 0.6rem;
	}
	@media (min-width: 760px) {
		.grid {
			grid-template-columns: repeat(3, minmax(0, 1fr));
			grid-auto-rows: 17rem;
		}
	}
	.tile {
		padding: 0;
		border: 0;
		overflow: hidden;
		border-radius: var(--inv-card-radius, 4px);
		cursor: zoom-in;
		background: var(--cin-bg-2);
	}
	.tile.wide {
		grid-column: span 2;
	}
	.tile img {
		width: 100%;
		height: 100%;
		object-fit: cover;
		transition: transform 1.2s ease;
	}
	.tile:hover img {
		transform: scale(1.05);
	}

	/* closing */
	.closing {
		padding-bottom: 6rem;
	}
	.quote {
		font-family: var(--cin-script);
		font-size: clamp(1.9rem, 7vw, 2.8rem);
		line-height: 1.35;
		color: var(--cin-gold-2);
		max-width: 34rem;
		margin: 0 auto;
	}
	.cin:lang(te) .quote,
	.cin:lang(hi) .quote {
		font-family: var(--cin-body);
		font-style: italic;
		font-size: clamp(1.3rem, 5vw, 1.8rem);
	}
	.seal {
		display: grid;
		place-items: center;
		width: 7rem;
		height: 7rem;
		margin: 3rem auto 2rem;
		border-radius: 999px;
		border: 1px solid var(--cin-gold);
		box-shadow:
			0 0 0 6px var(--cin-bg),
			0 0 0 7px var(--cin-line),
			0 0 40px rgb(201 163 95 / 0.2);
		font-family: var(--cin-display);
		font-size: 1.3rem;
		letter-spacing: 0.08em;
		color: var(--cin-gold-2);
	}
	.signoff {
		font-style: italic;
		color: var(--cin-muted);
	}
	.signoff span {
		font-family: var(--cin-display);
		font-style: normal;
		color: var(--cin-ink);
		letter-spacing: 0.08em;
	}
	.invited-by {
		margin-top: 0.4rem;
		color: var(--cin-muted);
	}
	.contacts {
		margin: 3rem auto 0;
		max-width: 26rem;
	}
	.contacts ul {
		list-style: none;
		margin-top: 0.8rem;
		display: grid;
		gap: 0.5rem;
	}
	.contacts li {
		display: flex;
		justify-content: space-between;
		gap: 1rem;
		padding-bottom: 0.5rem;
		border-bottom: 1px solid var(--cin-line);
		font-size: 1rem;
	}
	.contacts small {
		color: var(--cin-muted);
	}
	.contacts a {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		color: var(--cin-gold-2);
		text-decoration: none;
		white-space: nowrap;
	}
	.credit {
		margin-top: 3rem;
		font-size: 0.85rem;
		color: var(--cin-muted);
	}
	.made {
		display: inline-block;
		margin-top: 1rem;
		font-family: var(--cin-display);
		font-size: 0.6rem;
		letter-spacing: 0.3em;
		text-transform: uppercase;
		color: var(--cin-muted);
		text-decoration: none;
		opacity: 0.7;
	}

	@media (max-width: 40rem) {
		.made {
			display: inline-flex;
			align-items: center;
			min-block-size: 44px;
		}
	}

	/* ---------- reduced motion ---------- */
	@media (prefers-reduced-motion: reduce) {
		.grain,
		.opened .hero-media img {
			animation: none;
		}
		.hero-media img {
			transform: none;
		}
		.armed .hero-copy > *,
		.armed .names > *,
		.hero-copy > *,
		.names > * {
			opacity: 1;
			transform: none;
			filter: none;
		}
		.opened .hero-copy > *,
		.opened .names > * {
			animation: none;
		}
		.bar,
		.bar span {
			transition: none;
		}
	}
	.cin[data-motion='none'] .grain,
	.cin[data-motion='none'].opened .hero-media img {
		animation: none;
	}
	.cin[data-motion='none'] .hero-copy > *,
	.cin[data-motion='none'] .names > * {
		opacity: 1;
		transform: none;
		filter: none;
		animation: none !important;
	}

	/* Theme ornaments: light drops the film grain; none also drops the dividers. */
	.cin:is([data-ornaments='light'], [data-ornaments='none']) .grain,
	.cin[data-ornaments='none'] .ornament {
		display: none;
	}
</style>
