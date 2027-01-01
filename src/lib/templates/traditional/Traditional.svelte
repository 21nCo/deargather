<script lang="ts">
	import { responsiveImage } from '../shared/responsive.ts';
	import { themeStyle } from '../theme-vars.ts';
	import { formatBlessings } from '../shared/blessings.ts';
	import '@fontsource/yatra-one/400.css';
	import '@fontsource/cormorant-garamond/400.css';
	import '@fontsource/cormorant-garamond/500.css';
	import '@fontsource/cormorant-garamond/600.css';
	import '@fontsource/cormorant-garamond/400-italic.css';
	import '@fontsource/noto-serif-telugu/400.css';
	import '@fontsource/noto-serif-telugu/600.css';
	import '@fontsource/noto-serif-devanagari/400.css';
	import '@fontsource/noto-serif-devanagari/600.css';

	import Curtain from './Curtain.svelte';
	import { ornamentSets } from './ornaments.ts';
	import GuestOpening, { focusOpeningHeading, openingHeadingNeedsScroll } from '#lib/invitation/components/GuestOpening.svelte';
	import CalendarMenu from '#lib/invitation/components/CalendarMenu.svelte';
	import EventTime from '#lib/invitation/components/EventTime.svelte';
	import DirectionsMenu from '#lib/invitation/components/DirectionsMenu.svelte';
	import Rsvp from '#lib/invitation/components/Rsvp.svelte';
	import Lightbox from '#lib/invitation/components/Lightbox.svelte';
	import PhoneIcon from 'phosphor-svelte/lib/PhoneIcon';
	import { tick } from 'svelte';
	import { motionDisabled, reveal } from '#lib/invitation/motion.ts';
	import { ui } from '#lib/invitation/i18n.ts';
	import { eventStart, formatEventDate } from '#lib/invitation/time.ts';
	import { InvitationView, MusicPlayer, focal, pad, telHref } from '../shared/view.svelte.ts';
	import type { TemplateProps } from '../types';

	let props: TemplateProps = $props();
	const view = new InvitationView(() => props);
	const t = view.t;
	const c = $derived(view.c);
	const blessings = $derived(formatBlessings(t(c.families?.blessings)));
	const lang = $derived(view.lang);
	const ornaments = $derived(ornamentSets[props.design.ornamentSet ?? 'temple']);
	const ornamentLevel = $derived(props.design.theme?.ornaments ?? 'full');
	// The legacy curtain ignored the decoration level. Keep that behavior for designs with no set.
	const showCurtainOrnaments = $derived(props.design.ornamentSet === undefined || ornamentLevel !== 'none');
	// The host can turn the opening screen off in their theme.
	const skipGate = $derived((props.skipGate ?? false) || props.design.theme?.opening === 'none');

	const longDate = $derived(
		new Intl.DateTimeFormat(view.loc, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: view.tz }).format(
			eventStart(view.main, view.tz)
		)
	);

	let opened = $state(false);
	const music = new MusicPlayer();
	let namesEl = $state<HTMLElement>();
	let rootEl = $state<HTMLElement>();

	async function onOpen() {
		const scroll = openingHeadingNeedsScroll(namesEl);
		opened = true;
		if (c.music && !scroll) music.play(0.5);
		await tick();
		focusOpeningHeading(namesEl, scroll);
	}
	$effect(() => {
		if (skipGate) opened = true;
	});

	let armed = $state(false);
	$effect(() => {
		// Without a gate the hero is already on screen when the page loads: never hide it again.
		armed = !skipGate && !motionDisabled(rootEl);
	});
	// While the curtain is up, everything behind it is inert.
	let mounted = $state(false);
	$effect(() => {
		mounted = true;
	});
	const locked = $derived(mounted && !opened && !skipGate);

	let lightbox = $state<number | null>(null);
</script>

<div
	class="tr"
	bind:this={rootEl}
	class:opened
	class:armed
	data-motion={props.design.animations === 'none' ? 'none' : undefined}
	data-palette={props.design.palette ?? 'kumkum'}
	style={themeStyle(props.design)}
	data-ornaments={ornamentLevel}
	{lang}
>
	{#if !skipGate}
		<Curtain
			{lang}
			monogram={view.monogram}
			invocation={view.invocation}
			line={t(c.gateLine)}
			TopOrnament={showCurtainOrnaments ? ornaments.curtainTop : undefined}
			CenterOrnament={showCurtainOrnaments ? ornaments.curtainCenter : undefined}
			onopen={onOpen}
		/>
	{/if}

	{#if c.music}
		<audio bind:this={music.audio} src={c.music.src} loop preload="none" onpause={() => (music.playing = false)} onplay={() => (music.playing = true)}></audio>
	{/if}

	<GuestOpening {lang} languages={props.hideLanguageSwitch ? [] : c.languages.available} music={c.music ? music : undefined} {locked}>

		<!-- HERO -->
		<header class="hero" inert={locked}>
			<ornaments.heroTop class="hero-toran" />
			<div class="hero-inner">
				{#if view.invocation}<p class="invocation s1">{view.invocation}</p>{/if}
				{#if c.cover}
					<div class="arch s2">
						<img {...responsiveImage(c.cover.src, { width: '280px', boxAspect: 4 / 5 })} src={c.cover.src} alt={c.cover.alt ?? ''} style:object-position={focal(c.cover)} fetchpriority="high" />
					</div>
				{/if}
				{#if view.hasNames}
					<p class="kicker s3">{view.occasionLine}</p>
					<h1 class="names" tabindex="-1" bind:this={namesEl}>
						{#if view.name1}<span class="name s4">{view.name1}</span>{/if}
						{#if view.name2}
							{#if view.name1}<span class="amp s5" aria-label={ui('and', lang)}>&amp;</span>{/if}
							<span class="name s6">{view.name2}</span>
						{/if}
					</h1>
				{:else}
					<h1 class="kicker s3" tabindex="-1" bind:this={namesEl}>{view.occasionLine}</h1>
				{/if}
				<p class="date s7">{longDate}</p>
				{#if view.city}<p class="city s7">{view.city}</p>{/if}
			</div>
			<ornaments.heroBottom class="hero-kolam" />
		</header>
	</GuestOpening>

	<main inert={locked}>
		<!-- WELCOME -->
		{#if t(c.welcome) || blessings}
			<section class="sec welcome">
				<ornaments.welcome class="welcome-lamp" />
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
		<section class="sec couple" aria-labelledby="tr-couple">
			{@render Title('tr-couple', view.peopleHeading)}
			<div class="pair">
				{#each view.people as person, i (i)}
					<article class="person" use:reveal={{ delay: i * 120 }}>
						{#if person.photo}
							<div class="arch small">
								<img {...responsiveImage(person.photo.src, { width: '13rem', boxAspect: 4 / 5 })} src={person.photo.src} alt={person.photo.alt ?? t(person.name)} style:object-position={focal(person.photo)} loading="lazy" />
							</div>
						{/if}
						<h3 class="person-name">{t(person.fullName) || t(person.name)}</h3>
						{#if t(person.parents)}<p class="parents">{t(person.parents)}</p>{/if}
						{#if t(person.bio)}<p class="bio">{t(person.bio)}</p>{/if}
					</article>
					{#if i === 0 && view.p2}
						<div class="pair-amp" aria-hidden="true">&amp;</div>
					{/if}
				{/each}
			</div>
		</section>

		<!-- STORY -->
		{#if c.story.length}
			<section class="sec story" aria-labelledby="tr-story">
				{@render Title('tr-story', ui('ourStory', lang))}
				<ol class="chapters">
					{#each c.story as chapter, i (i)}
						<li class="chapter" use:reveal>
							<span class="no" aria-hidden="true">{pad(i + 1)}</span>
							{#if t(chapter.when)}<p class="when">{t(chapter.when)}</p>{/if}
							<h3>{t(chapter.title)}</h3>
							{#if t(chapter.body)}<p>{t(chapter.body)}</p>{/if}
							{#if chapter.photo}
								<img class="chapter-photo" {...responsiveImage(chapter.photo.src, { width: { vw: 100, max: 22 }, boxAspect: 4 / 3 })} src={chapter.photo.src} alt={chapter.photo.alt ?? ''} style:object-position={focal(chapter.photo)} loading="lazy" />
							{/if}
						</li>
					{/each}
				</ol>
			</section>
		{/if}

		<!-- COUNTDOWN -->
		<section class="countdown" aria-label={ui('countdown', lang)}>
			<ornaments.bandTop class="band-kolam top" />
			<div class="cd-inner" use:reveal>
				{#if view.phase === 'before'}<p class="label">{ui('countdown', lang)}</p>{/if}
				<p class="cd-event">{t(view.cdEvent.name)}</p>
				<p class="cd-date">{formatEventDate(view.cdEvent, view.tz, view.loc)}</p>
				{#if view.phase === 'today'}
					<p class="cd-today">{ui('itsToday', lang)}</p>
				{:else if view.phase === 'after'}
					<p class="cd-today">{ui('celebrated', lang)}</p>
				{:else}
					{@const parts = view.countdown.parts}
					<div class="cd-grid" aria-live="off">
						{#each [['days', parts?.days], ['hours', parts?.hours], ['minutes', parts?.minutes], ['seconds', parts?.seconds]] as const as [k, n] (k)}
							<div class="cd-cell">
								<span class="cd-num">{n == null ? '--' : pad(n)}</span>
								<span class="cd-label">{ui(k, lang)}</span>
							</div>
						{/each}
					</div>
				{/if}
			</div>
			<ornaments.bandBottom class="band-kolam bottom" />
		</section>

		<!-- EVENTS -->
		<section class="sec events" aria-labelledby="tr-events">
			{@render Title('tr-events', ui('programme', lang))}
			<ol class="cards">
				{#each view.events as e (e.id)}
					{@const venue = view.venueOf(e)}
					<li class="card" class:main={e.id === view.main.id} use:reveal>
						<h3>{t(e.name)}</h3>
						<p class="ev-when">
							<span>{formatEventDate(e, view.tz, view.loc)}</span>
							<span class="time"><EventTime event={e} venueZone={view.tz} {lang} region={c.region} /></span>
						</p>
						{#if t(e.description)}<p class="desc">{t(e.description)}</p>{/if}
						{#if venue}
							<div class="venue">
								<p class="venue-name">{t(venue.name)}</p>
								<p class="venue-addr">{t(venue.address)}</p>
								{#if t(venue.notes)}<p class="venue-notes">{t(venue.notes)}</p>{/if}
							</div>
						{/if}
						{#if t(e.dressCode)}
							<p class="dress"><span>{ui('dressCode', lang)}</span> {t(e.dressCode)}</p>
						{/if}
						<div class="actions">
							{#if venue}
								<DirectionsMenu {lang} class="btn" name={t(venue.name)} address={t(venue.address)} mapsUrl={venue.mapsUrl} />
							{/if}
							<CalendarMenu {lang} class="btn ghost" filename="{view.slug}-{e.id}" entry={view.calendar(e)} />
						</div>
					</li>
				{/each}
			</ol>
		</section>

		<!-- GALLERY -->
		{#if c.gallery.length}
			<section class="sec gallery" aria-labelledby="tr-gallery">
				{@render Title('tr-gallery', ui('gallery', lang))}
				<div class="grid">
					{#each c.gallery as g, i (g.src + i)}
						<button
							type="button"
							class="tile"
							aria-label={g.alt ? `${ui('viewPhoto', lang)} ${i + 1}: ${g.alt}` : `${ui('viewPhoto', lang)} ${i + 1}`}
							onclick={() => (lightbox = i)}
							use:reveal={{ delay: (i % 3) * 80 }}
						>
							<img {...responsiveImage(g.src, { width: '50vw', boxAspect: 4 / 5, zoom: 1.04 })} src={g.src} alt={g.alt ?? ''} loading="lazy" style:object-position={focal(g)} />
						</button>
					{/each}
				</div>
			</section>
		{/if}

		<!-- RSVP -->
		{#if c.rsvp.enabled}
			<section class="sec rsvp" aria-labelledby="tr-rsvp">
				{@render Title('tr-rsvp', ui('rsvpTitle', lang))}
				<Rsvp content={c} {lang} slug={view.slug} siteKey={props.rsvp?.siteKey} preview={props.rsvp?.preview ?? true} headingId="tr-rsvp" />
			</section>
		{/if}

		<!-- CLOSING -->
		<footer class="closing">
			<ornaments.closing class="closing-toran" />
			<div class="closing-inner">
				{#if t(c.closing?.quote)}<p class="quote" use:reveal>{t(c.closing?.quote)}</p>{/if}
				{#if t(c.closing?.message)}<p class="message" use:reveal>{t(c.closing?.message)}</p>{/if}
				<p class="seal" use:reveal aria-hidden="true">{view.monogram}</p>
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
			</div>
			{@render props.manageRsvp?.()}
		</footer>
	</main>

	{#if c.gallery.length}
		<Lightbox images={c.gallery} bind:index={lightbox} {lang} />
	{/if}
</div>

{#snippet Title(id: string, text: string)}
	<div class="title-wrap" use:reveal>
		<svg class="title-orn" viewBox="0 0 60 20" aria-hidden="true">
			<path d="M0 10 H38" stroke="currentColor" stroke-width="1" />
			<path d="M48 2 L56 10 L48 18 L40 10Z" fill="none" stroke="currentColor" stroke-width="1.2" />
			<circle cx="48" cy="10" r="2" fill="currentColor" />
		</svg>
		<h2 {id} class="title">{text}</h2>
		<svg class="title-orn flip" viewBox="0 0 60 20" aria-hidden="true">
			<path d="M0 10 H38" stroke="currentColor" stroke-width="1" />
			<path d="M48 2 L56 10 L48 18 L40 10Z" fill="none" stroke="currentColor" stroke-width="1.2" />
			<circle cx="48" cy="10" r="2" fill="currentColor" />
		</svg>
	</div>
{/snippet}

<style>
	/* ---------- tokens ---------- */
	.tr {
		/* kumkum: maroon & gold (default) */
		--tr-bg: #fbf3e3;
		--tr-bg-2: #f4e6cb;
		--tr-paper: #fffaf0;
		--tr-ink: #2e1810;
		--tr-muted: #6f5443;
		--tr-accent: #7d1a1d;
		--tr-silk: #8b1d24;
		--tr-silk-2: #6c121a;
		--tr-deep: #3d080c;
		--tr-on-silk: #f8e7c7;
		--tr-gold: #c39032;
		--tr-gold-2: #ecc770;
		--tr-gold-text: #7a520c;
		--tr-line: rgb(125 26 29 / 0.25);
		--tr-leaf: #3f7d2c;
		--tr-leaf-2: #5c9a3c;
		--tr-leaf-vein: #2b5a1e;
		--tr-marigold: #f5a10b;
		--tr-marigold-2: #d46a06;
		--tr-flame: #f59e0b;
		--tr-flame-core: #fde68a;

		--tr-display: var(--inv-bengali-first,) 'Yatra One', 'Noto Serif Devanagari', 'Noto Serif Telugu', 'Noto Serif Bengali Script', serif;
		--tr-body: var(--inv-bengali-first,) 'Cormorant Garamond', 'Noto Serif Telugu', 'Noto Serif Devanagari', 'Noto Serif Bengali Script', Georgia, serif;

		/* consumed by shared components */
		--inv-ink: var(--tr-ink);
		--inv-muted: var(--tr-muted);
		--inv-accent: var(--tr-accent);
		--inv-on-accent: var(--tr-on-silk);
		--inv-line: var(--tr-line);
		--inv-chip-bg: rgb(255 250 240 / 0.88);
		--inv-menu-bg: var(--tr-paper);
		--inv-hover: rgb(125 26 29 / 0.08);

		position: relative;
		min-height: 100svh;
		background: var(--tr-bg);
		color: var(--tr-ink);
		font-family: var(--tr-body);
		font-size: 1.15rem;
		line-height: 1.65;
		overflow-x: clip;
	}
	.tr[data-palette='peacock'] {
		--tr-bg: #f6f2e7;
		--tr-bg-2: #e9e3d0;
		--tr-paper: #fffcf4;
		--tr-ink: #132629;
		--tr-muted: #4d6064;
		--tr-accent: #0d5160;
		--tr-silk: #0f5566;
		--tr-silk-2: #0a3f4c;
		--tr-deep: #06262e;
		--tr-on-silk: #f3e8cc;
		--tr-line: rgb(13 81 96 / 0.25);
		--inv-hover: rgb(13 81 96 / 0.08);
	}
	.tr[data-palette='mango'] {
		--tr-bg: #fbf6e3;
		--tr-bg-2: #f3e9c4;
		--tr-paper: #fffcf0;
		--tr-ink: #1f2a14;
		--tr-muted: #57603f;
		--tr-accent: #2f5a20;
		--tr-silk: #3b6b2a;
		--tr-silk-2: #2b521e;
		--tr-deep: #16300f;
		--tr-on-silk: #fbefc6;
		--tr-line: rgb(47 90 32 / 0.25);
		--tr-gold-2: #f4dc95;
		--tr-leaf: #6e9a2f;
		--tr-leaf-2: #8db43f;
		--inv-hover: rgb(47 90 32 / 0.08);
	}

	.tr:not(:lang(en), :lang(es)) :global(*) {
		letter-spacing: 0 !important;
	}
	.tr:not(:lang(en), :lang(es)) {
		line-height: 1.85;
	}

	/* ---------- reveal ---------- */
	.tr :global([data-reveal='pending']) {
		opacity: 0;
		transform: translateY(22px);
	}
	.tr :global([data-reveal='in']) {
		opacity: 1;
		transform: none;
		transition:
			opacity 1s ease var(--reveal-delay, 0ms),
			transform 1.1s cubic-bezier(0.2, 0.7, 0.2, 1) var(--reveal-delay, 0ms);
	}


	.label {
		margin: 0 0 0.4rem;
		font-size: 0.8rem;
		font-weight: 600;
		letter-spacing: 0.22em;
		text-transform: uppercase;
		color: var(--tr-gold-text);
	}
	.title-wrap {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 0.9rem;
		margin-bottom: 2.6rem;
		color: var(--tr-gold);
	}
	.title-orn {
		width: 3.4rem;
		flex: none;
	}
	.title-orn.flip {
		transform: scaleX(-1);
	}
	@media (max-width: 520px) {
		.title-orn {
			display: none;
		}
	}
	.title {
		margin: 0;
		font-family: var(--tr-display);
		font-weight: 400;
		font-size: clamp(1.9rem, 7vw, 2.6rem);
		line-height: 1.2;
		text-align: center;
		color: var(--tr-accent);
	}

	/* ---------- hero ---------- */
	.hero {
		position: relative;
		min-height: var(--guest-hero-min-height, 100svh);
		display: grid;
		place-items: center;
		padding: var(--guest-hero-traditional-top, 6.5rem) 1.5rem var(--guest-hero-traditional-bottom, 4.5rem);
		background:
			radial-gradient(80% 60% at 50% 35%, color-mix(in srgb, var(--tr-silk) 70%, #000) 0%, var(--tr-deep) 100%);
		color: var(--tr-on-silk);
		overflow: hidden;
	}
	.hero :global(.hero-toran) {
		position: absolute;
		top: 0;
		left: 0;
		width: 100%;
		height: clamp(56px, 9vw, 90px);
	}
	.hero :global(.hero-kolam) {
		position: absolute;
		bottom: 1rem;
		left: 0;
		color: var(--tr-gold);
		opacity: 0.7;
	}
	.hero-inner {
		max-width: 40rem;
		text-align: center;
	}
	.invocation {
		margin: 0 0 min(1.4rem, var(--guest-hero-detail-gap, 1.4rem));
		font-family: var(--tr-display);
		font-size: 1.05rem;
		letter-spacing: 0.14em;
		color: var(--tr-gold-2);
	}
	.arch {
		width: min(clamp(200px, 56vw, 280px), var(--guest-hero-portrait-width, 280px));
		aspect-ratio: 4 / 5;
		margin: 0 auto var(--guest-hero-detail-gap, 1.8rem);
		border-radius: 50% 50% 0.6rem 0.6rem / 36% 36% 0.6rem 0.6rem;
		overflow: hidden;
		border: 3px solid var(--tr-gold);
		outline: 1px solid var(--tr-gold);
		outline-offset: 5px;
		box-shadow: 0 20px 40px rgb(0 0 0 / 0.35);
	}
	.arch.small {
		width: 13rem;
	}
	.arch img {
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
	.kicker {
		margin: 0;
		font-size: 0.85rem;
		letter-spacing: 0.24em;
		text-transform: uppercase;
		color: var(--tr-gold-2);
	}
	.names {
		margin: 0.7rem 0 0.9rem;
		display: grid;
		justify-items: center;
		font-family: var(--tr-display);
		font-weight: 400;
		line-height: 1.1;
		color: var(--tr-on-silk);
		outline: none;
	}
	.name {
		font-size: clamp(2.8rem, 12vw, 4.6rem);
	}
	.amp {
		font-family: var(--tr-body);
		font-style: italic;
		font-size: clamp(1.6rem, 6vw, 2.2rem);
		color: var(--tr-gold-2);
	}
	.date {
		margin: 0;
		font-size: 1.25rem;
	}
	.city {
		margin: 0.2rem 0 0;
		font-size: 0.85rem;
		letter-spacing: 0.3em;
		text-transform: uppercase;
		color: var(--tr-gold-2);
	}
	.armed:not(.opened) :is(.s1, .s2, .s3, .s4, .s5, .s6, .s7) {
		opacity: 0;
	}
	.armed.opened :is(.s1, .s2, .s3, .s4, .s5, .s6, .s7) {
		animation: rise 1.2s cubic-bezier(0.2, 0.7, 0.2, 1) both;
	}
	.armed.opened .s1 { animation-delay: 1s; }
	.armed.opened .s2 { animation-delay: 1.2s; }
	.armed.opened .s3 { animation-delay: 1.5s; }
	.armed.opened .s4 { animation-delay: 1.7s; }
	.armed.opened .s5 { animation-delay: 1.9s; }
	.armed.opened .s6 { animation-delay: 2.05s; }
	.armed.opened .s7 { animation-delay: 2.3s; }
	@keyframes rise {
		from { opacity: 0; transform: translateY(18px); }
		to { opacity: 1; transform: none; }
	}

	/* ---------- sections ---------- */
	.sec {
		padding: 5rem 1.5rem;
		max-width: 64rem;
		margin: 0 auto;
	}
	.welcome {
		max-width: 42rem;
		text-align: center;
	}
	.welcome :global(.welcome-lamp) {
		width: 4rem;
		height: 4rem;
		margin-bottom: 1.2rem;
	}
	.lede {
		margin: 0;
		font-size: clamp(1.35rem, 4.4vw, 1.7rem);
		font-style: italic;
		line-height: 1.55;
	}
	.blessings {
		margin-top: 2.4rem;
	}
	.blessings p:last-child {
		margin: 0;
		font-size: 1.2rem;
	}

	/* couple */
	.pair {
		display: grid;
		gap: 2rem;
		justify-items: center;
	}
	@media (min-width: 760px) {
		.pair {
			grid-template-columns: 1fr auto 1fr;
			align-items: center;
		}
	}
	.person {
		max-width: 22rem;
		text-align: center;
	}
	.person-name {
		margin: 0;
		font-family: var(--tr-display);
		font-weight: 400;
		font-size: 1.7rem;
		line-height: 1.25;
		color: var(--tr-accent);
	}
	.parents {
		margin: 0.3rem 0 0;
		font-style: italic;
		color: var(--tr-muted);
	}
	.bio {
		margin: 0.8rem 0 0;
	}
	.pair-amp {
		font-family: var(--tr-display);
		font-size: 2.6rem;
		color: var(--tr-gold);
	}

	/* story */
	.chapters {
		list-style: none;
		margin: 0 auto;
		padding: 0;
		max-width: 44rem;
		display: grid;
		gap: 1.4rem;
	}
	.chapter {
		position: relative;
		padding: 1.6rem 1.6rem 1.5rem 4.4rem;
		border-left: 3px solid var(--tr-gold);
		background: var(--tr-paper);
		border-radius: 0 var(--inv-card-radius, 1rem) var(--inv-card-radius, 1rem) 0;
	}
	.no {
		position: absolute;
		left: 1.2rem;
		top: 1.45rem;
		font-family: var(--tr-display);
		font-size: 1.5rem;
		color: var(--tr-gold);
	}
	.chapter h3 {
		margin: 0;
		font-family: var(--tr-display);
		font-weight: 400;
		font-size: 1.4rem;
		line-height: 1.3;
		color: var(--tr-accent);
	}
	.chapter p {
		margin: 0.4rem 0 0;
	}
	.when {
		margin: 0 0 0.2rem !important;
		font-size: 0.82rem;
		font-weight: 600;
		letter-spacing: 0.2em;
		text-transform: uppercase;
		color: var(--tr-gold-text);
	}
	.chapter-photo {
		margin-top: 1rem;
		width: 100%;
		max-width: 22rem;
		aspect-ratio: 4 / 3;
		object-fit: cover;
		border-radius: var(--inv-card-radius, 0.8rem);
	}

	/* countdown */
	.countdown {
		position: relative;
		padding: 4.2rem 1.5rem;
		background: var(--tr-deep);
		color: var(--tr-on-silk);
		text-align: center;
	}
	.countdown :global(.band-kolam) {
		position: absolute;
		left: 0;
		color: var(--tr-gold);
		opacity: 0.6;
	}
	.countdown :global(.band-kolam.top) {
		top: 0.8rem;
	}
	.countdown :global(.band-kolam.bottom) {
		bottom: 0.8rem;
	}
	.countdown .label {
		color: var(--tr-gold-2);
	}
	.cd-event {
		margin: 0;
		font-family: var(--tr-display);
		font-size: clamp(1.9rem, 7vw, 2.6rem);
		line-height: 1.2;
		color: var(--tr-gold-2);
	}
	.cd-date {
		margin: 0.3rem 0 0;
	}
	.cd-today {
		margin: 1.4rem 0 0;
		font-size: 1.4rem;
		font-style: italic;
	}
	.cd-grid {
		display: flex;
		justify-content: center;
		gap: clamp(0.5rem, 3vw, 1.2rem);
		margin-top: 1.8rem;
	}
	.cd-cell {
		display: grid;
		place-items: center;
		align-content: center;
		width: clamp(4.1rem, 18vw, 5.6rem);
		aspect-ratio: 4 / 5;
		border: 1px solid var(--tr-gold);
		border-radius: 50% 50% 0.5rem 0.5rem / 34% 34% 0.5rem 0.5rem;
		background: rgb(255 255 255 / 0.04);
	}
	.cd-num {
		font-family: var(--tr-display);
		font-size: clamp(1.5rem, 6vw, 2rem);
		line-height: 1.1;
		font-variant-numeric: tabular-nums;
		color: var(--tr-gold-2);
	}
	.cd-label {
		font-size: 0.58rem;
		letter-spacing: 0.08em;
		text-transform: uppercase;
	}

	/* events */
	.cards {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: 1.6rem;
	}
	@media (min-width: 760px) {
		.cards {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
	}
	.card {
		position: relative;
		padding: 2rem 1.6rem 1.7rem;
		background: var(--tr-paper);
		border: 1px solid var(--tr-gold);
		outline: 1px solid var(--tr-line);
		outline-offset: -8px;
		border-radius: var(--inv-card-radius, 0.4rem);
	}
	.card.main {
		background: linear-gradient(180deg, var(--tr-paper), var(--tr-bg-2));
		box-shadow: 0 14px 40px rgb(60 20 10 / 0.12);
	}
	.card h3 {
		margin: 0;
		font-family: var(--tr-display);
		font-weight: 400;
		font-size: 1.6rem;
		line-height: 1.25;
		color: var(--tr-accent);
	}
	.ev-when {
		display: flex;
		flex-wrap: wrap;
		gap: 0.2rem 0.8rem;
		margin: 0.5rem 0 0;
		font-weight: 600;
	}
	.ev-when .time {
		font-weight: 400;
		color: var(--tr-muted);
	}
	.desc {
		margin: 0.8rem 0 0;
	}
	.venue {
		margin-top: 1rem;
		padding-top: 0.9rem;
		border-top: 1px solid var(--tr-line);
	}
	.venue p {
		margin: 0;
	}
	.venue-name {
		font-weight: 600;
	}
	.venue-addr,
	.venue-notes {
		color: var(--tr-muted);
		font-size: 1.02rem;
	}
	.dress {
		margin: 0.8rem 0 0;
		font-style: italic;
	}
	.dress span {
		font-style: normal;
		font-size: 0.78rem;
		font-weight: 600;
		letter-spacing: 0.2em;
		text-transform: uppercase;
		color: var(--tr-gold-text);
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
		padding: 0.55rem 1.1rem;
		border-radius: var(--inv-button-radius, 0.4rem);
		font-family: var(--tr-body);
		font-size: 1rem;
		font-weight: 600;
		text-decoration: none;
		cursor: pointer;
		background: var(--tr-accent);
		color: var(--tr-on-accent, var(--tr-on-silk));
		border: 1px solid transparent;
	}
	.actions :global(.btn.ghost) {
		background: transparent;
		color: var(--tr-accent);
		border-color: var(--tr-gold);
	}
	.actions :global(.btn:focus-visible) {
		outline: 2px solid var(--tr-accent);
		outline-offset: 2px;
	}

	/* gallery */
	.grid {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 0.8rem;
	}
	@media (min-width: 760px) {
		.grid {
			grid-template-columns: repeat(3, minmax(0, 1fr));
		}
	}
	.tile {
		padding: 0;
		border: 2px solid var(--tr-gold);
		border-radius: 50% 50% 0.4rem 0.4rem / 30% 30% 0.4rem 0.4rem;
		overflow: hidden;
		aspect-ratio: 4 / 5;
		cursor: zoom-in;
		background: var(--tr-bg-2);
	}
	.tile img {
		display: block;
		width: 100%;
		height: 100%;
		object-fit: cover;
		transition: transform 0.6s ease;
	}
	.tile:hover img {
		transform: scale(1.04);
	}
	.tile:focus-visible {
		outline: 2px solid var(--tr-accent);
		outline-offset: 3px;
	}

	/* closing */
	.closing {
		position: relative;
		padding: 6rem 1.5rem 7rem;
		background: var(--tr-deep);
		color: var(--tr-on-silk);
		text-align: center;
	}
	.closing :global(.closing-toran) {
		position: absolute;
		top: 0;
		left: 0;
		width: 100%;
		height: clamp(50px, 8vw, 80px);
	}
	.closing-inner {
		max-width: 36rem;
		margin: 0 auto;
	}
	.closing .label {
		color: var(--tr-gold-2);
	}
	.quote {
		margin: 0;
		font-size: clamp(1.3rem, 4vw, 1.6rem);
		font-style: italic;
	}
	.message {
		margin: 1rem 0 0;
	}
	.seal {
		display: grid;
		place-items: center;
		width: 7rem;
		height: 7rem;
		margin: 2.4rem auto 0;
		border-radius: 50%;
		border: 2px solid var(--tr-gold);
		outline: 1px solid var(--tr-gold);
		outline-offset: 5px;
		font-family: var(--tr-display);
		font-size: 1.4rem;
		color: var(--tr-gold-2);
	}
	.signoff {
		margin: 1.4rem 0 0;
	}
	.signoff span {
		color: var(--tr-gold-2);
	}
	.invited-by {
		margin: 0.4rem 0 0;
		font-style: italic;
	}
	.contacts {
		margin: 2.6rem auto 0;
	}
	.contacts ul {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: 0.6rem;
	}
	.contacts li {
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		gap: 0.2rem 0.8rem;
	}
	.contacts small {
		opacity: 0.8;
		font-size: 0.9em;
	}
	.contacts a {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		color: var(--tr-gold-2);
		text-decoration: none;
	}
	.credit {
		margin: 2.4rem 0 0;
		font-size: 0.9rem;
		opacity: 0.8;
	}
	.made {
		display: inline-block;
		margin-top: 1.4rem;
		font-size: 0.8rem;
		letter-spacing: 0.2em;
		text-transform: uppercase;
		color: var(--tr-on-silk);
		opacity: 0.75;
		text-decoration: none;
	}
	.made:hover {
		opacity: 1;
	}

	@media (max-width: 40rem) {
		.made {
			display: inline-flex;
			align-items: center;
			min-block-size: 44px;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.armed.opened :is(.s1, .s2, .s3, .s4, .s5, .s6, .s7) {
			animation: none;
		}
	}

	/* Theme ornaments: light drops the kolam borders; none also drops the torans and lamps. */
	.tr:is([data-ornaments='light'], [data-ornaments='none']) :global(:is(.hero-kolam, .band-kolam)),
	.tr[data-ornaments='none'] :global(:is(.hero-toran, .closing-toran, .welcome-lamp)) {
		display: none;
	}
</style>
