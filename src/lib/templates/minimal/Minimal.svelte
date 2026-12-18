<script lang="ts">
	import { responsiveImage } from '../shared/responsive.ts';
	import { themeStyle } from '../theme-vars.ts';
	import { formatBlessings } from '../shared/blessings.ts';
	import '@fontsource-variable/inter';
	import '@fontsource/cormorant-garamond/400.css';
	import '@fontsource/cormorant-garamond/400-italic.css';
	import '@fontsource/noto-serif-telugu/400.css';
	import '@fontsource/noto-serif-devanagari/400.css';

	import Cover from './Cover.svelte';
	import GuestOpening, { focusOpeningHeading, openingHeadingNeedsScroll } from '#lib/invitation/components/GuestOpening.svelte';
	import CalendarMenu from '#lib/invitation/components/CalendarMenu.svelte';
	import EventTime from '#lib/invitation/components/EventTime.svelte';
	import DirectionsMenu from '#lib/invitation/components/DirectionsMenu.svelte';
	import Rsvp from '#lib/invitation/components/Rsvp.svelte';
	import Lightbox from '#lib/invitation/components/Lightbox.svelte';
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
	// The host can turn the opening screen off in their theme.
	const skipGate = $derived((props.skipGate ?? false) || props.design.theme?.opening === 'none');

	const longDate = $derived(
		new Intl.DateTimeFormat(view.loc, { day: 'numeric', month: 'long', year: 'numeric', timeZone: view.tz }).format(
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
		if (c.music && !scroll) music.play(0.45);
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
	let mounted = $state(false);
	$effect(() => {
		mounted = true;
	});
	const locked = $derived(mounted && !opened && !skipGate);

	let lightbox = $state<number | null>(null);
</script>

<div
	class="mn"
	bind:this={rootEl}
	class:opened
	class:armed
	data-motion={props.design.animations === 'none' ? 'none' : undefined}
	data-palette={props.design.palette ?? 'paper'}
	style={themeStyle(props.design)}
	data-ornaments={props.design.theme?.ornaments ?? 'full'}
	{lang}
>
	{#if !skipGate}
		<Cover {lang} names={view.coupleNames} date={longDate} line={t(c.gateLine)} onopen={onOpen} />
	{/if}

	{#if c.music}
		<audio bind:this={music.audio} src={c.music.src} loop preload="none" onpause={() => (music.playing = false)} onplay={() => (music.playing = true)}></audio>
	{/if}

	<GuestOpening {lang} languages={props.hideLanguageSwitch ? [] : c.languages.available} music={c.music ? music : undefined} {locked}>

		<!-- HERO -->
		<header class="hero" inert={locked}>
			<div class="hero-copy">
				{#if view.invocation}<p class="invocation s1">{view.invocation}</p>{/if}
				{#if view.hasNames}
					<p class="kicker s1">{view.occasionLine}</p>
					<h1 class="names s2" tabindex="-1" bind:this={namesEl}>
						{#if view.name1 && view.name2}
							{view.name1}{' '}<span class="amp" aria-label={ui('and', lang)}>&amp;</span>{' '}{view.name2}
						{:else}
							{view.name1 || view.name2}
						{/if}
					</h1>
				{:else}
					<h1 class="kicker s1" tabindex="-1" bind:this={namesEl}>{view.occasionLine}</h1>
				{/if}
				<p class="meta s3">
					<span>{longDate}</span>
					{#if view.city}<span class="sep" aria-hidden="true">/</span><span>{view.city}</span>{/if}
				</p>
			</div>
			{#if c.cover}
				<div class="hero-media s4">
					<img {...responsiveImage(c.cover.src, { width: '100vw', boxAspect: 4 / 5 })} src={c.cover.src} alt={c.cover.alt ?? ''} style:object-position={focal(c.cover)} fetchpriority="high" />
				</div>
			{/if}
		</header>
	</GuestOpening>

	<main inert={locked}>
		{#if t(c.welcome) || blessings}
			<section class="row">
				<p class="row-label">{pad(1)}</p>
				<div class="row-body">
					{#if t(c.welcome)}<p class="lede" use:reveal>{t(c.welcome)}</p>{/if}
					{#if blessings}
						<p class="small" use:reveal><span class="muted">{ui('withBlessings', lang)}</span> {blessings}</p>
					{/if}
				</div>
			</section>
		{/if}

		<section class="row" aria-labelledby="mn-couple">
			<h2 id="mn-couple" class="row-label">{view.peopleHeading}</h2>
			<div class="row-body pair">
				{#each view.people as person, i (i)}
					<article class="person" use:reveal={{ delay: i * 100 }}>
						{#if person.photo}
							<img class="portrait" {...responsiveImage(person.photo.src, { width: '100vw', boxAspect: 4 / 5 })} src={person.photo.src} alt={person.photo.alt ?? t(person.name)} style:object-position={focal(person.photo)} loading="lazy" />
						{/if}
						<h3>{t(person.fullName) || t(person.name)}</h3>
						{#if t(person.parents)}<p class="muted">{t(person.parents)}</p>{/if}
						{#if t(person.bio)}<p>{t(person.bio)}</p>{/if}
					</article>
				{/each}
			</div>
		</section>

		{#if c.story.length}
			<section class="row" aria-labelledby="mn-story">
				<h2 id="mn-story" class="row-label">{ui('ourStory', lang)}</h2>
				<ol class="row-body story">
					{#each c.story as chapter, i (i)}
						<li use:reveal>
							{#if t(chapter.when)}<p class="muted small">{t(chapter.when)}</p>{/if}
							<h3>{t(chapter.title)}</h3>
							{#if t(chapter.body)}<p>{t(chapter.body)}</p>{/if}
							{#if chapter.photo}
								<img class="chapter-photo" {...responsiveImage(chapter.photo.src, { width: { vw: 100, max: 28 }, boxAspect: 3 / 2 })} src={chapter.photo.src} alt={chapter.photo.alt ?? ''} style:object-position={focal(chapter.photo)} loading="lazy" />
							{/if}
						</li>
					{/each}
				</ol>
			</section>
		{/if}

		<section class="row" aria-label={ui('countdown', lang)}>
			<p class="row-label">{view.phase === 'before' ? ui('countdown', lang) : t(view.cdEvent.name)}</p>
			<div class="row-body" use:reveal>
				{#if view.phase === 'before'}
					<p class="cd-event">{t(view.cdEvent.name)}</p>
					<p class="muted">{formatEventDate(view.cdEvent, view.tz, view.loc)}</p>
					{@const parts = view.countdown.parts}
					<div class="cd-grid" aria-live="off">
						{#each [['days', parts?.days], ['hours', parts?.hours], ['minutes', parts?.minutes], ['seconds', parts?.seconds]] as const as [k, n] (k)}
							<div>
								<span class="cd-num">{n == null ? '--' : pad(n)}</span>
								<span class="cd-label">{ui(k, lang)}</span>
							</div>
						{/each}
					</div>
				{:else}
					<p class="lede">{view.phase === 'today' ? ui('itsToday', lang) : ui('celebrated', lang)}</p>
				{/if}
			</div>
		</section>

		<section class="row" aria-labelledby="mn-events">
			<h2 id="mn-events" class="row-label">{ui('programme', lang)}</h2>
			<ol class="row-body events">
				{#each view.events as e (e.id)}
					{@const venue = view.venueOf(e)}
					<li class="event" use:reveal>
						<div class="ev-head">
							<h3>{t(e.name)}</h3>
							<p class="ev-when">{formatEventDate(e, view.tz, view.loc)} · <EventTime event={e} venueZone={view.tz} {lang} region={c.region} /></p>
						</div>
						{#if t(e.description)}<p>{t(e.description)}</p>{/if}
						{#if venue}
							<p class="venue">
								{t(venue.name)}<span class="muted">, {t(venue.address)}</span>
								{#if t(venue.notes)}<br /><span class="muted small">{t(venue.notes)}</span>{/if}
							</p>
						{/if}
						{#if t(e.dressCode)}<p class="small"><span class="muted">{ui('dressCode', lang)}:</span> {t(e.dressCode)}</p>{/if}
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

		{#if c.gallery.length}
			<section class="row" aria-labelledby="mn-gallery">
				<h2 id="mn-gallery" class="row-label">{ui('gallery', lang)}</h2>
				<div class="row-body grid">
					{#each c.gallery as g, i (g.src + i)}
						<button
							type="button"
							class="tile"
							aria-label={g.alt ? `${ui('viewPhoto', lang)} ${i + 1}: ${g.alt}` : `${ui('viewPhoto', lang)} ${i + 1}`}
							onclick={() => (lightbox = i)}
							use:reveal={{ delay: (i % 3) * 60 }}
						>
							<img {...responsiveImage(g.src, { width: '50vw', boxAspect: 1 })} src={g.src} alt={g.alt ?? ''} loading="lazy" style:object-position={focal(g)} />
						</button>
					{/each}
				</div>
			</section>
		{/if}

		{#if c.rsvp.enabled}
			<section class="row" aria-labelledby="mn-rsvp">
				<h2 id="mn-rsvp" class="row-label">{ui('rsvp', lang)}</h2>
				<div class="row-body">
					<Rsvp content={c} {lang} slug={view.slug} siteKey={props.rsvp?.siteKey} preview={props.rsvp?.preview ?? true} headingId="mn-rsvp" />
				</div>
			</section>
		{/if}

		<footer class="closing">
			{#if t(c.closing?.quote)}<p class="quote" use:reveal>{t(c.closing?.quote)}</p>{/if}
			{#if t(c.closing?.message)}<p use:reveal>{t(c.closing?.message)}</p>{/if}
			{#if t(c.closing?.signoff)}<p class="signoff" use:reveal><span class="muted">{ui('thankYou', lang)},</span> {t(c.closing?.signoff)}</p>{/if}
			{#if t(c.families?.invitedBy)}<p class="muted">{t(c.families?.invitedBy)}</p>{/if}
			{#if c.contacts.length}
				<div class="contacts">
					<p class="muted small">{ui('contact', lang)}</p>
					<ul>
						{#each c.contacts as ct, ci (ci)}
							<li>
								{ct.name}{#if ct.role}<span class="muted"> · {ct.role}</span>{/if}
								<a href={telHref(ct.phone)}>{ct.phone}</a>
							</li>
						{/each}
					</ul>
				</div>
			{/if}
			<div class="foot">
				{#if c.music?.credit}<p class="muted small">♪ {c.music.title ? `${c.music.title} — ` : ''}{c.music.credit}</p>{/if}
				<a class="made" href="/" data-sveltekit-reload>{ui('madeWith', lang)}</a>
			</div>
			{@render props.manageRsvp?.()}
		</footer>
	</main>

	{#if c.gallery.length}
		<Lightbox images={c.gallery} bind:index={lightbox} {lang} />
	{/if}
</div>

<style>
	.mn {
		--guest-opening-min-height: 0px;
		/* paper (default) */
		--mn-bg: #fafaf7;
		--mn-ink: #151515;
		--mn-muted: #6b6b66;
		--mn-line: rgb(21 21 21 / 0.14);
		--mn-tile: #ecece6;
		--mn-display: var(--inv-bengali-first,) 'Cormorant Garamond', 'Noto Serif Telugu', 'Noto Serif Devanagari', 'Noto Serif Bengali Script', Georgia, serif;
		--mn-body: var(--inv-bengali-first,) 'Inter Variable', 'Noto Serif Telugu', 'Noto Serif Devanagari', 'Noto Serif Bengali Script', system-ui, sans-serif;

		--inv-ink: var(--mn-ink);
		--inv-muted: var(--mn-muted);
		--inv-accent: var(--mn-ink);
		--inv-on-accent: var(--mn-bg);
		--inv-line: var(--mn-line);
		--inv-chip-bg: color-mix(in srgb, var(--mn-bg) 88%, transparent);
		--inv-menu-bg: var(--mn-bg);
		--inv-hover: color-mix(in srgb, var(--mn-ink) 7%, transparent);

		position: relative;
		min-height: 100svh;
		background: var(--mn-bg);
		color: var(--mn-ink);
		font-family: var(--mn-body);
		font-size: 1rem;
		line-height: 1.65;
		overflow-x: clip;
	}
	.mn[data-palette='sand'] {
		--mn-bg: #f3eee6;
		--mn-ink: #2a2420;
		--mn-muted: #74685d;
		--mn-line: rgb(42 36 32 / 0.16);
		--mn-tile: #e6ded2;
	}
	.mn[data-palette='night'] {
		--mn-bg: #111213;
		--mn-ink: #ecebe6;
		--mn-muted: #9a9993;
		--mn-line: rgb(236 235 230 / 0.16);
		--inv-error: #ff9d8f;
		--mn-tile: #1c1d1f;
	}

	/* Indic scripts: tracking breaks conjuncts and there is no case; give stacked marks room. */
	.mn:not(:lang(en), :lang(es)) :global(*) {
		letter-spacing: 0 !important;
	}
	.mn:not(:lang(en), :lang(es)) {
		line-height: 1.85;
	}
	.mn:not(:lang(en), :lang(es)) :is(.names, .lede, .quote, h3) {
		line-height: 1.35;
	}

	.mn :global([data-reveal='pending']) {
		opacity: 0;
		transform: translateY(14px);
	}
	.mn :global([data-reveal='in']) {
		opacity: 1;
		transform: none;
		transition:
			opacity 0.8s ease var(--reveal-delay, 0ms),
			transform 0.9s cubic-bezier(0.2, 0.7, 0.2, 1) var(--reveal-delay, 0ms);
	}


	.muted {
		color: var(--mn-muted);
	}
	.small {
		font-size: 0.875rem;
	}
	h3 {
		margin: 0;
		font-family: var(--mn-display);
		font-weight: 400;
		font-size: 1.6rem;
		line-height: 1.2;
	}
	p {
		margin: 0.5rem 0 0;
	}

	/* hero */
	.hero {
		inline-size: 100%;
		max-width: 72rem;
		margin: 0 auto;
		padding: var(--guest-hero-top-padding, 6rem) 1.5rem 3rem;
		display: grid;
		gap: 2.5rem;
	}
	@media (min-width: 900px) {
		.hero {
			min-height: 100svh;
			grid-template-columns: 1.1fr 1fr;
			align-items: end;
			padding-bottom: 4rem;
		}
	}
	.invocation,
	.kicker {
		margin: 0 0 0.4rem;
		font-size: 0.8rem;
		letter-spacing: 0.2em;
		text-transform: uppercase;
		color: var(--mn-muted);
	}
	.names {
		margin: 1rem 0 0;
		font-family: var(--mn-display);
		font-weight: 400;
		font-size: clamp(3.2rem, 13vw, 6.4rem);
		line-height: 0.98;
		letter-spacing: -0.015em;
		outline: none;
	}
	.amp {
		font-style: italic;
		color: var(--mn-muted);
	}
	.meta {
		display: flex;
		flex-wrap: wrap;
		gap: 0.6rem;
		margin-top: 1.6rem;
		font-size: 0.95rem;
	}
	.sep {
		color: var(--mn-muted);
	}
	.hero-media {
		aspect-ratio: 4 / 5;
		overflow: hidden;
		background: var(--mn-tile);
	}
	.hero-media img {
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
	.armed:not(.opened) :is(.s1, .s2, .s3, .s4) {
		opacity: 0;
	}
	.armed.opened :is(.s1, .s2, .s3, .s4) {
		animation: rise 1s cubic-bezier(0.2, 0.7, 0.2, 1) both;
	}
	.armed.opened .s1 { animation-delay: 0.7s; }
	.armed.opened .s2 { animation-delay: 0.85s; }
	.armed.opened .s3 { animation-delay: 1.05s; }
	.armed.opened .s4 { animation-delay: 0.9s; }
	@keyframes rise {
		from { opacity: 0; transform: translateY(14px); }
		to { opacity: 1; transform: none; }
	}

	/* rows: a label column and a content column, separated by rules */
	.row {
		max-width: 72rem;
		margin: 0 auto;
		padding: 3rem 1.5rem;
		border-top: 1px solid var(--mn-line);
		display: grid;
		gap: 1rem;
	}
	@media (min-width: 900px) {
		.row {
			grid-template-columns: 16rem 1fr;
			gap: 2rem;
			padding: 4.5rem 1.5rem;
		}
	}
	.row-label {
		margin: 0;
		font-family: var(--mn-body);
		font-size: 0.8rem;
		font-weight: 500;
		letter-spacing: 0.2em;
		text-transform: uppercase;
		color: var(--mn-muted);
	}
	.row-body {
		margin: 0;
		padding: 0;
		max-width: 46rem;
	}
	.lede {
		margin: 0;
		font-family: var(--mn-display);
		font-size: clamp(1.5rem, 4.4vw, 2rem);
		line-height: 1.35;
	}

	.pair {
		display: grid;
		gap: 2.5rem;
	}
	@media (min-width: 640px) {
		.pair {
			grid-template-columns: 1fr 1fr;
		}
	}
	.portrait {
		display: block;
		width: 100%;
		aspect-ratio: 4 / 5;
		object-fit: cover;
		margin-bottom: 1rem;
		background: var(--mn-tile);
	}

	.story {
		list-style: none;
		display: grid;
		gap: 2.2rem;
	}
	.chapter-photo {
		display: block;
		margin-top: 1rem;
		width: 100%;
		max-width: 28rem;
		aspect-ratio: 3 / 2;
		object-fit: cover;
	}

	.cd-event {
		margin: 0;
		font-family: var(--mn-display);
		font-size: 1.6rem;
	}
	.cd-grid {
		display: grid;
		grid-template-columns: repeat(4, minmax(0, 1fr));
		gap: 1rem;
		margin-top: 1.4rem;
		max-width: 30rem;
	}
	.cd-num {
		display: block;
		font-family: var(--mn-display);
		font-size: clamp(2.4rem, 10vw, 3.6rem);
		line-height: 1;
		font-variant-numeric: tabular-nums;
	}
	.cd-label {
		font-size: 0.72rem;
		letter-spacing: 0.14em;
		text-transform: uppercase;
		color: var(--mn-muted);
	}

	.events {
		list-style: none;
		display: grid;
	}
	.event {
		padding: 1.6rem 0;
		border-bottom: 1px solid var(--mn-line);
	}
	.event:first-child {
		padding-top: 0;
	}
	.ev-head {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		justify-content: space-between;
		gap: 0.2rem 1rem;
	}
	.ev-when {
		margin: 0;
		font-size: 0.9rem;
		font-variant-numeric: tabular-nums;
		color: var(--mn-muted);
	}
	.venue {
		margin-top: 0.7rem;
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-start;
		gap: 0.5rem;
		margin-top: 1rem;
	}
	.actions :global(.btn) {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		padding: 0.45rem 0.95rem;
		border-radius: var(--inv-button-radius, 999px);
		font: inherit;
		font-size: 0.85rem;
		text-decoration: none;
		cursor: pointer;
		background: var(--mn-ink);
		color: var(--mn-bg);
		border: 1px solid var(--mn-ink);
	}
	.actions :global(.btn.ghost) {
		background: transparent;
		color: var(--mn-ink);
		border-color: var(--mn-line);
	}
	.actions :global(.btn:focus-visible) {
		outline: 2px solid var(--mn-ink);
		outline-offset: 2px;
	}

	.grid {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 0.5rem;
	}
	@media (min-width: 640px) {
		.grid {
			grid-template-columns: repeat(3, minmax(0, 1fr));
		}
	}
	.tile {
		padding: 0;
		border: 0;
		aspect-ratio: 1;
		overflow: hidden;
		cursor: zoom-in;
		background: var(--mn-tile);
	}
	.tile img {
		display: block;
		width: 100%;
		height: 100%;
		object-fit: cover;
		transition: opacity 0.3s ease;
	}
	.tile:hover img {
		opacity: 0.88;
	}
	.tile:focus-visible {
		outline: 2px solid var(--mn-ink);
		outline-offset: 2px;
	}

	.closing {
		max-width: 72rem;
		margin: 0 auto;
		padding: 5rem 1.5rem 7rem;
		border-top: 1px solid var(--mn-line);
	}
	.quote {
		margin: 0;
		max-width: 40rem;
		font-family: var(--mn-display);
		font-style: italic;
		font-size: clamp(1.6rem, 5vw, 2.3rem);
		line-height: 1.3;
	}
	.signoff {
		margin-top: 2rem;
	}
	.contacts {
		margin-top: 2.4rem;
	}
	.contacts ul {
		list-style: none;
		margin: 0.4rem 0 0;
		padding: 0;
		display: grid;
		gap: 0.3rem;
	}
	.contacts a {
		margin-left: 0.6rem;
		color: inherit;
		text-underline-offset: 3px;
	}
	.foot {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		gap: 1rem;
		margin-top: 4rem;
		padding-top: 1.4rem;
		border-top: 1px solid var(--mn-line);
	}
	.foot p {
		margin: 0;
	}
	.made {
		font-size: 0.8rem;
		color: var(--mn-muted);
		text-decoration: none;
	}
	.made:hover {
		color: var(--mn-ink);
	}

	@media (max-width: 40rem) {
		.foot {
			align-items: center;
		}
		.made {
			display: inline-flex;
			align-items: center;
			min-block-size: 44px;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.armed.opened :is(.s1, .s2, .s3, .s4) {
			animation: none;
		}
	}
</style>
