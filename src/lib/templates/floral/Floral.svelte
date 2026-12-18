<script lang="ts">
	import { responsiveImage } from '../shared/responsive.ts';
	import { themeStyle } from '../theme-vars.ts';
	import { formatBlessings } from '../shared/blessings.ts';
	import '@fontsource/cormorant-garamond/400.css';
	import '@fontsource/cormorant-garamond/500.css';
	import '@fontsource/cormorant-garamond/400-italic.css';
	import '@fontsource/pinyon-script/400.css';
	import '@fontsource/noto-serif-telugu/400.css';
	import '@fontsource/noto-serif-devanagari/400.css';

	import Envelope from './Envelope.svelte';
	import Blossom from './Blossom.svelte';
	import Spray from './Spray.svelte';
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
	// While the envelope is up, everything behind it is inert.
	let mounted = $state(false);
	$effect(() => {
		mounted = true;
	});
	const locked = $derived(mounted && !opened && !skipGate);

	let lightbox = $state<number | null>(null);
</script>

<div
	class="flo"
	bind:this={rootEl}
	class:opened
	class:armed
	data-motion={props.design.animations === 'none' ? 'none' : undefined}
	data-palette={props.design.palette ?? 'blush'}
	style={themeStyle(props.design)}
	data-ornaments={props.design.theme?.ornaments ?? 'full'}
	{lang}
>
	{#if !skipGate}
		<Envelope
			{lang}
			monogram={view.monogram}
			names={view.coupleNames}
			invocation={view.invocation}
			line={t(c.gateLine)}
			onopen={onOpen}
		/>
	{/if}

	{#if c.music}
		<audio bind:this={music.audio} src={c.music.src} loop preload="none" onpause={() => (music.playing = false)} onplay={() => (music.playing = true)}></audio>
	{/if}

	<GuestOpening {lang} languages={props.hideLanguageSwitch ? [] : c.languages.available} music={c.music ? music : undefined} {locked}>

		<!-- HERO -->
		<header class="hero" inert={locked}>
			<Spray class="corner tl" />
			<Spray class="corner br" flip="xy" />
			<div class="hero-inner">
				{#if view.invocation}<p class="invocation s1">{view.invocation}</p>{/if}
				{#if c.cover}
					<div class="wreath s2">
						<div class="portrait">
							<img {...responsiveImage(c.cover.src, { width: '260px', boxAspect: 1 })} src={c.cover.src} alt={c.cover.alt ?? ''} style:object-position={focal(c.cover)} fetchpriority="high" />
						</div>
						<Blossom class="wreath-bloom a" />
						<Blossom class="wreath-bloom b" tone={2} petals={6} />
						<Blossom class="wreath-bloom c" />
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
		</header>
	</GuestOpening>

	<main inert={locked}>
		<!-- WELCOME -->
		{#if t(c.welcome) || blessings}
			<section class="sec welcome">
				{@render Divider()}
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
		<section class="sec couple" aria-labelledby="flo-couple">
			<h2 id="flo-couple" class="title" use:reveal>{view.peopleHeading}</h2>
			<div class="pair">
				{#each view.people as person, i (i)}
					<article class="person" use:reveal={{ delay: i * 120 }}>
						{#if person.photo}
							<div class="oval">
								<img {...responsiveImage(person.photo.src, { width: '13rem', boxAspect: 4 / 5 })} src={person.photo.src} alt={person.photo.alt ?? t(person.name)} style:object-position={focal(person.photo)} loading="lazy" />
							</div>
						{/if}
						<h3 class="person-name">{t(person.fullName) || t(person.name)}</h3>
						{#if t(person.parents)}<p class="parents">{t(person.parents)}</p>{/if}
						{#if t(person.bio)}<p class="bio">{t(person.bio)}</p>{/if}
					</article>
					{#if i === 0 && view.p2}
						<div class="pair-amp" aria-hidden="true"><Blossom class="pair-bloom" tone={2} /></div>
					{/if}
				{/each}
			</div>
		</section>

		<!-- STORY -->
		{#if c.story.length}
			<section class="sec story" aria-labelledby="flo-story">
				<h2 id="flo-story" class="title" use:reveal>{ui('ourStory', lang)}</h2>
				<ol class="timeline">
					{#each c.story as chapter, i (i)}
						<li class="chapter" use:reveal>
							<span class="marker" aria-hidden="true"><Blossom tone={i % 2 ? 2 : 1} /></span>
							<div class="chapter-body">
								{#if t(chapter.when)}<p class="when">{t(chapter.when)}</p>{/if}
								<h3>{t(chapter.title)}</h3>
								{#if t(chapter.body)}<p>{t(chapter.body)}</p>{/if}
							</div>
							{#if chapter.photo}
								<img class="chapter-photo" {...responsiveImage(chapter.photo.src, { width: { vw: 100, max: 22 }, boxAspect: 4 / 3 })} src={chapter.photo.src} alt={chapter.photo.alt ?? ''} style:object-position={focal(chapter.photo)} loading="lazy" />
							{/if}
						</li>
					{/each}
				</ol>
			</section>
		{/if}

		<!-- COUNTDOWN -->
		<section class="sec countdown" aria-label={ui('countdown', lang)}>
			<div class="cd-card" use:reveal>
				<Spray class="cd-spray" />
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
		</section>

		<!-- EVENTS -->
		<section class="sec events" aria-labelledby="flo-events">
			<h2 id="flo-events" class="title" use:reveal>{ui('programme', lang)}</h2>
			<ol class="cards">
				{#each view.events as e (e.id)}
					{@const venue = view.venueOf(e)}
					<li class="card" class:main={e.id === view.main.id} use:reveal>
						<div class="card-deco" aria-hidden="true"><Spray class="card-spray" flip="x" /></div>
						<h3>{t(e.name)}</h3>
						<p class="when">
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
			<section class="sec gallery" aria-labelledby="flo-gallery">
				<h2 id="flo-gallery" class="title" use:reveal>{ui('gallery', lang)}</h2>
				<div class="masonry">
					{#each c.gallery as g, i (g.src + i)}
						<button
							type="button"
							class="tile"
							aria-label={g.alt ? `${ui('viewPhoto', lang)} ${i + 1}: ${g.alt}` : `${ui('viewPhoto', lang)} ${i + 1}`}
							onclick={() => (lightbox = i)}
							use:reveal={{ delay: (i % 3) * 80 }}
						>
							<img {...responsiveImage(g.src)} src={g.src} alt={g.alt ?? ''} loading="lazy" style:object-position={focal(g)} />
						</button>
					{/each}
				</div>
			</section>
		{/if}

		<!-- RSVP -->
		{#if c.rsvp.enabled}
			<section class="sec rsvp" aria-labelledby="flo-rsvp">
				<h2 id="flo-rsvp" class="title" use:reveal>{ui('rsvpTitle', lang)}</h2>
				<Rsvp content={c} {lang} slug={view.slug} siteKey={props.rsvp?.siteKey} preview={props.rsvp?.preview ?? true} headingId="flo-rsvp" />
			</section>
		{/if}

		<!-- CLOSING -->
		<footer class="sec closing">
			<Spray class="corner bl" flip="y" />
			<Spray class="corner br2" flip="xy" />
			{@render Divider()}
			{#if t(c.closing?.quote)}<p class="quote" use:reveal>{t(c.closing?.quote)}</p>{/if}
			{#if t(c.closing?.message)}<p class="message" use:reveal>{t(c.closing?.message)}</p>{/if}
			<p class="mono" use:reveal aria-hidden="true">{view.monogram}</p>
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

{#snippet Divider()}
	<div class="divider" aria-hidden="true" use:reveal>
		<span></span>
		<Blossom class="divider-bloom" />
		<span></span>
	</div>
{/snippet}

<style>
	/* ---------- tokens ---------- */
	.flo {
		/* blush & sage (default) */
		--fl-bg: #fbf5f0;
		--fl-bg-2: #f5e9e2;
		--fl-paper: #fffdfa;
		--fl-ink: #3b2a2a;
		--fl-muted: #735e5a;
		--fl-accent: #9c4552;
		--fl-on-accent: #fffaf7;
		--fl-line: rgb(156 69 82 / 0.22);
		--fl-petal: #f4cfcc;
		--fl-petal-2: #e7a9ad;
		--fl-petal-line: rgb(156 69 82 / 0.35);
		--fl-heart: #e9b872;
		--fl-heart-2: #b77b3b;
		--fl-leaf: #a9bb9a;
		--fl-leaf-line: #7f9671;
		--fl-envelope: #efd9d2;
		--fl-envelope-2: #ead0c8;
		--fl-envelope-3: #e4c5bc;
		--fl-seal: #9c4552;
		--fl-seal-hi: #c46a77;

		--fl-display: var(--inv-bengali-first,) 'Cormorant Garamond', 'Noto Serif Telugu', 'Noto Serif Devanagari', 'Noto Serif Bengali Script', Georgia, serif;
		--fl-body: var(--inv-bengali-first,) 'Cormorant Garamond', 'Noto Serif Telugu', 'Noto Serif Devanagari', 'Noto Serif Bengali Script', Georgia, serif;
		--fl-script: var(--inv-bengali-first,) 'Pinyon Script', 'Cormorant Garamond', 'Noto Serif Telugu', 'Noto Serif Devanagari', 'Noto Serif Bengali Script', cursive;

		/* consumed by shared components */
		--inv-ink: var(--fl-ink);
		--inv-muted: var(--fl-muted);
		--inv-accent: var(--fl-accent);
		--inv-on-accent: var(--fl-on-accent);
		--inv-line: var(--fl-line);
		--inv-chip-bg: rgb(255 253 250 / 0.85);
		--inv-menu-bg: var(--fl-paper);
		--inv-hover: rgb(156 69 82 / 0.08);

		position: relative;
		min-height: 100svh;
		background: var(--fl-bg);
		color: var(--fl-ink);
		font-family: var(--fl-body);
		font-size: 1.15rem;
		line-height: 1.65;
		overflow-x: clip;
	}
	.flo[data-palette='marigold'] {
		--fl-bg: #fdf7e8;
		--fl-bg-2: #f8ebcb;
		--fl-paper: #fffcf2;
		--fl-ink: #3a2414;
		--fl-muted: #7a5f45;
		--fl-accent: #a8430f;
		--fl-on-accent: #fffaf0;
		--fl-line: rgb(168 67 15 / 0.22);
		--fl-petal: #f8bf3c;
		--fl-petal-2: #ef8a23;
		--fl-petal-line: rgb(168 67 15 / 0.35);
		--fl-heart: #b7410e;
		--fl-heart-2: #fde68a;
		--fl-leaf: #7f9a44;
		--fl-leaf-line: #5d7a2d;
		--fl-envelope: #f6dfa9;
		--fl-envelope-2: #f1d496;
		--fl-envelope-3: #ecc982;
		--fl-seal: #a8430f;
		--fl-seal-hi: #d9682a;
		--inv-chip-bg: rgb(255 252 242 / 0.85);
		--inv-hover: rgb(168 67 15 / 0.08);
	}
	.flo[data-palette='jasmine'] {
		--fl-bg: #f4f6f1;
		--fl-bg-2: #e6ece3;
		--fl-paper: #fdfefb;
		--fl-ink: #1f2d26;
		--fl-muted: #5a6b61;
		--fl-accent: #2c6449;
		--fl-on-accent: #f7fbf8;
		--fl-line: rgb(44 100 73 / 0.22);
		--fl-petal: #ffffff;
		--fl-petal-2: #f1f4ec;
		--fl-petal-line: rgb(44 100 73 / 0.45);
		--fl-heart: #e7c66b;
		--fl-heart-2: #a8862c;
		--fl-leaf: #6f9c7d;
		--fl-leaf-line: #3f7457;
		--fl-envelope: #dfe8dc;
		--fl-envelope-2: #d4e0d1;
		--fl-envelope-3: #c8d7c5;
		--fl-seal: #2c6449;
		--fl-seal-hi: #4b8a6a;
		--inv-chip-bg: rgb(253 254 251 / 0.85);
		--inv-hover: rgb(44 100 73 / 0.08);
	}

	/* Indic scripts: no tracking, no case, a little more line height. */
	.flo:not(:lang(en), :lang(es)) :global(*) {
		letter-spacing: 0 !important;
	}
	.flo:not(:lang(en), :lang(es)) {
		line-height: 1.85;
	}

	/* ---------- reveal ---------- */
	.flo :global([data-reveal='pending']) {
		opacity: 0;
		transform: translateY(22px);
	}
	.flo :global([data-reveal='in']) {
		opacity: 1;
		transform: none;
		transition:
			opacity 1s ease var(--reveal-delay, 0ms),
			transform 1.1s cubic-bezier(0.2, 0.7, 0.2, 1) var(--reveal-delay, 0ms);
	}


	.label {
		margin: 0 0 0.4rem;
		font-size: 0.8rem;
		letter-spacing: 0.24em;
		text-transform: uppercase;
		color: var(--fl-muted);
	}
	.title {
		margin: 0 0 2.4rem;
		text-align: center;
		font-family: var(--fl-script);
		font-weight: 400;
		font-size: clamp(2.6rem, 9vw, 3.6rem);
		line-height: 1.1;
		color: var(--fl-accent);
	}

	/* ---------- hero ---------- */
	.hero {
		position: relative;
		min-height: var(--guest-hero-min-height, 100svh);
		display: grid;
		place-items: center;
		padding: var(--guest-hero-top-padding, 5rem) 1.5rem 4rem;
		overflow: hidden;
		background: radial-gradient(90% 70% at 50% 40%, var(--fl-paper) 0%, var(--fl-bg) 70%);
	}
	.hero :global(.corner) {
		position: absolute;
		width: clamp(150px, 38vw, 300px);
		height: auto;
		pointer-events: none;
	}
	.hero :global(.corner.tl) {
		top: -10px;
		left: -10px;
	}
	.hero :global(.corner.br) {
		bottom: -10px;
		right: -10px;
	}
	.hero-inner {
		position: relative;
		max-width: 40rem;
		text-align: center;
	}
	.invocation {
		margin: 0 0 1.4rem;
		font-size: 1rem;
		letter-spacing: 0.22em;
		color: var(--fl-accent);
	}
	.wreath {
		position: relative;
		width: min(clamp(190px, 52vw, 260px), var(--guest-hero-portrait-width, 260px));
		aspect-ratio: 1;
		margin: 0 auto var(--guest-hero-detail-gap, 1.8rem);
	}
	.portrait {
		position: absolute;
		inset: 0;
		border-radius: 50%;
		overflow: hidden;
		border: 6px solid var(--fl-paper);
		box-shadow:
			0 0 0 1px var(--fl-line),
			0 18px 40px rgb(60 30 30 / 0.15);
	}
	.portrait img {
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
	.wreath :global(.wreath-bloom) {
		position: absolute;
		filter: drop-shadow(0 4px 6px rgb(0 0 0 / 0.08));
	}
	.wreath :global(.wreath-bloom.a) {
		width: 30%;
		left: -8%;
		bottom: 2%;
	}
	.wreath :global(.wreath-bloom.b) {
		width: 20%;
		left: 14%;
		bottom: -8%;
	}
	.wreath :global(.wreath-bloom.c) {
		width: 18%;
		right: -2%;
		top: 4%;
	}
	.kicker {
		margin: 0;
		font-size: 0.85rem;
		letter-spacing: 0.26em;
		text-transform: uppercase;
		color: var(--fl-muted);
	}
	.names {
		margin: 0.6rem 0 0.8rem;
		display: grid;
		justify-items: center;
		font-family: var(--fl-script);
		font-weight: 400;
		line-height: 1;
		color: var(--fl-accent);
		outline: none;
	}
	.name {
		font-size: clamp(3.4rem, 15vw, 5.6rem);
	}
	.amp {
		font-family: var(--fl-display);
		font-style: italic;
		font-size: clamp(1.6rem, 6vw, 2.2rem);
		color: var(--fl-muted);
		margin: 0.2rem 0;
	}
	.date {
		margin: 0;
		font-size: 1.2rem;
		letter-spacing: 0.06em;
	}
	.city {
		margin: 0.2rem 0 0;
		font-size: 0.85rem;
		letter-spacing: 0.3em;
		text-transform: uppercase;
		color: var(--fl-muted);
	}
	/* entrance, once the envelope opens */
	.armed:not(.opened) :is(.s1, .s2, .s3, .s4, .s5, .s6, .s7) {
		opacity: 0;
	}
	.armed.opened :is(.s1, .s2, .s3, .s4, .s5, .s6, .s7) {
		animation: rise 1.2s cubic-bezier(0.2, 0.7, 0.2, 1) both;
	}
	.armed.opened .s1 { animation-delay: 0.9s; }
	.armed.opened .s2 { animation-delay: 1.1s; }
	.armed.opened .s3 { animation-delay: 1.4s; }
	.armed.opened .s4 { animation-delay: 1.6s; }
	.armed.opened .s5 { animation-delay: 1.85s; }
	.armed.opened .s6 { animation-delay: 2s; }
	.armed.opened .s7 { animation-delay: 2.3s; }
	@keyframes rise {
		from { opacity: 0; transform: translateY(18px); }
		to { opacity: 1; transform: none; }
	}

	/* ---------- sections ---------- */
	.sec {
		position: relative;
		padding: 5rem 1.5rem;
		max-width: 64rem;
		margin: 0 auto;
	}
	.divider {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 0.9rem;
		margin: 0 auto 2.2rem;
		max-width: 20rem;
	}
	.divider span {
		flex: 1;
		height: 1px;
		background: var(--fl-line);
	}
	.divider :global(.divider-bloom) {
		width: 2.2rem;
		height: 2.2rem;
	}
	.welcome {
		max-width: 42rem;
		text-align: center;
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
	.oval {
		width: 13rem;
		aspect-ratio: 4 / 5;
		margin: 0 auto 1.3rem;
		border-radius: 50%;
		overflow: hidden;
		border: 5px solid var(--fl-paper);
		box-shadow:
			0 0 0 1px var(--fl-line),
			0 14px 30px rgb(60 30 30 / 0.12);
	}
	.oval img {
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
	.person-name {
		margin: 0;
		font-family: var(--fl-display);
		font-weight: 500;
		font-size: 1.7rem;
	}
	.parents {
		margin: 0.3rem 0 0;
		font-style: italic;
		color: var(--fl-muted);
	}
	.bio {
		margin: 0.8rem 0 0;
	}
	.pair-amp :global(.pair-bloom) {
		width: 3.4rem;
		height: 3.4rem;
	}

	/* story */
	.timeline {
		list-style: none;
		margin: 0 auto;
		padding: 0;
		max-width: 40rem;
		position: relative;
	}
	.timeline::before {
		content: '';
		position: absolute;
		left: 1.1rem;
		top: 0.6rem;
		bottom: 0.6rem;
		width: 1px;
		background: var(--fl-line);
	}
	.chapter {
		position: relative;
		display: grid;
		grid-template-columns: 2.2rem 1fr;
		gap: 0 1.1rem;
		padding-bottom: 2.4rem;
	}
	.marker {
		width: 2.2rem;
		height: 2.2rem;
		background: var(--fl-bg);
		border-radius: 50%;
	}
	.marker :global(svg) {
		width: 100%;
		height: 100%;
	}
	.chapter-body h3 {
		margin: 0;
		font-family: var(--fl-display);
		font-weight: 500;
		font-size: 1.5rem;
		line-height: 1.3;
	}
	.chapter-body p {
		margin: 0.4rem 0 0;
	}
	.when {
		color: var(--fl-accent);
		font-size: 0.85rem !important;
		letter-spacing: 0.2em;
		text-transform: uppercase;
	}
	.chapter-photo {
		grid-column: 2;
		margin-top: 1rem;
		width: 100%;
		max-width: 22rem;
		aspect-ratio: 4 / 3;
		object-fit: cover;
		border-radius: var(--inv-card-radius, 1rem);
	}

	/* countdown */
	.countdown {
		padding-top: 2rem;
		padding-bottom: 2rem;
	}
	.cd-card {
		position: relative;
		max-width: 40rem;
		margin: 0 auto;
		padding: 3rem 1.5rem 2.6rem;
		text-align: center;
		border-radius: var(--inv-card-radius, 1.6rem);
		background: var(--fl-paper);
		border: 1px solid var(--fl-line);
		box-shadow: 0 20px 50px rgb(60 30 30 / 0.07);
		overflow: hidden;
	}
	.cd-card :global(.cd-spray) {
		position: absolute;
		top: -12px;
		left: -12px;
		width: 120px;
		opacity: 0.9;
	}
	.cd-event {
		margin: 0;
		font-family: var(--fl-script);
		font-size: clamp(2.2rem, 8vw, 3rem);
		line-height: 1.1;
		color: var(--fl-accent);
	}
	.cd-date {
		margin: 0.3rem 0 0;
		color: var(--fl-muted);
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
		width: clamp(4.1rem, 18vw, 5.4rem);
		aspect-ratio: 1;
		border-radius: 50%;
		border: 1px solid var(--fl-line);
		background: var(--fl-bg);
	}
	.cd-num {
		font-family: var(--fl-display);
		font-size: clamp(1.5rem, 6vw, 2rem);
		line-height: 1;
		font-variant-numeric: tabular-nums;
	}
	.cd-label {
		font-size: 0.58rem;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--fl-muted);
	}

	/* events */
	.cards {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: 1.4rem;
	}
	@media (min-width: 760px) {
		.cards {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
	}
	.card {
		position: relative;
		padding: 2rem 1.6rem 1.7rem;
		border-radius: var(--inv-card-radius, 1.4rem);
		background: var(--fl-paper);
		border: 1px solid var(--fl-line);
	}
	/* Clips the corner spray to the card's rounded corner without clipping the calendar menu. */
	.card-deco {
		position: absolute;
		inset: 0;
		border-radius: inherit;
		overflow: hidden;
		pointer-events: none;
	}
	.card.main {
		border-color: color-mix(in srgb, var(--fl-accent) 45%, transparent);
		box-shadow: 0 14px 40px rgb(60 30 30 / 0.08);
	}
	.card :global(.card-spray) {
		position: absolute;
		top: -14px;
		right: -14px;
		width: 96px;
		opacity: 0.85;
		pointer-events: none;
	}
	.card h3 {
		margin: 0;
		padding-right: 3.5rem;
		font-family: var(--fl-display);
		font-weight: 500;
		font-size: 1.75rem;
		line-height: 1.2;
		color: var(--fl-accent);
	}
	.card .when {
		display: flex;
		flex-wrap: wrap;
		gap: 0.2rem 0.8rem;
		margin: 0.5rem 0 0;
		color: var(--fl-ink);
	}
	.card .time {
		color: var(--fl-muted);
	}
	.desc {
		margin: 0.8rem 0 0;
	}
	.venue {
		margin-top: 1rem;
		padding-top: 0.9rem;
		border-top: 1px dashed var(--fl-line);
	}
	.venue p {
		margin: 0;
	}
	.venue-name {
		font-weight: 500;
	}
	.venue-addr,
	.venue-notes {
		color: var(--fl-muted);
		font-size: 1.02rem;
	}
	.dress {
		margin: 0.8rem 0 0;
		font-style: italic;
	}
	.dress span {
		font-style: normal;
		font-size: 0.78rem;
		letter-spacing: 0.2em;
		text-transform: uppercase;
		color: var(--fl-accent);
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
		border-radius: var(--inv-button-radius, 999px);
		font-family: var(--fl-body);
		font-size: 0.95rem;
		letter-spacing: 0.04em;
		text-decoration: none;
		cursor: pointer;
		background: var(--fl-accent);
		color: var(--fl-on-accent);
		border: 1px solid transparent;
	}
	.actions :global(.btn.ghost) {
		background: transparent;
		color: var(--fl-accent);
		border-color: var(--fl-line);
	}
	.actions :global(.btn:focus-visible) {
		outline: 2px solid var(--fl-accent);
		outline-offset: 2px;
	}

	/* gallery */
	.masonry {
		columns: 2 12rem;
		column-gap: 0.8rem;
	}
	.tile {
		display: block;
		width: 100%;
		margin: 0 0 0.8rem;
		padding: 0;
		border: 0;
		border-radius: var(--inv-card-radius, 1rem);
		overflow: hidden;
		break-inside: avoid;
		cursor: zoom-in;
		background: var(--fl-bg-2);
	}
	.tile img {
		display: block;
		width: 100%;
		height: auto;
		transition: transform 0.6s ease;
	}
	.tile:hover img {
		transform: scale(1.03);
	}
	.tile:focus-visible {
		outline: 2px solid var(--fl-accent);
		outline-offset: 3px;
	}

	/* closing */
	.closing {
		max-width: none;
		text-align: center;
		padding-bottom: 7rem;
		overflow: hidden;
		background: linear-gradient(180deg, var(--fl-bg) 0%, var(--fl-bg-2) 100%);
	}
	.closing :global(.corner) {
		position: absolute;
		width: clamp(130px, 30vw, 240px);
		pointer-events: none;
	}
	.closing :global(.corner.bl) {
		left: -10px;
		bottom: -10px;
	}
	.closing :global(.corner.br2) {
		right: -10px;
		bottom: -10px;
	}
	.quote {
		max-width: 34rem;
		margin: 0 auto;
		font-size: clamp(1.3rem, 4vw, 1.6rem);
		font-style: italic;
	}
	.message {
		max-width: 34rem;
		margin: 1rem auto 0;
	}
	.mono {
		margin: 2.4rem 0 0;
		font-family: var(--fl-script);
		font-size: 3rem;
		line-height: 1;
		color: var(--fl-accent);
	}
	.signoff {
		margin: 1rem 0 0;
		color: var(--fl-muted);
	}
	.signoff span {
		color: var(--fl-ink);
	}
	.invited-by {
		margin: 0.4rem 0 0;
		font-style: italic;
	}
	.contacts {
		margin: 2.6rem auto 0;
		max-width: 24rem;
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
		color: var(--fl-muted);
		font-size: 0.9em;
	}
	.contacts a {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		color: var(--fl-accent);
		text-decoration: none;
	}
	.credit {
		margin: 2.4rem 0 0;
		font-size: 0.9rem;
		color: var(--fl-muted);
	}
	.made {
		display: inline-block;
		margin-top: 1.4rem;
		font-size: 0.8rem;
		letter-spacing: 0.2em;
		text-transform: uppercase;
		color: var(--fl-muted);
		text-decoration: none;
	}
	.made:hover {
		color: var(--fl-accent);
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

	/* Theme ornaments: light drops the corner sprays; none drops every flower decoration. */
	.flo:is([data-ornaments='light'], [data-ornaments='none']) :global(.corner),
	.flo:is([data-ornaments='light'], [data-ornaments='none']) .card-deco,
	.flo[data-ornaments='none'] :global(:is(.wreath-bloom, .cd-spray, .divider-bloom, .pair-bloom)),
	.flo[data-ornaments='none'] .marker :global(svg) {
		display: none;
	}
</style>
