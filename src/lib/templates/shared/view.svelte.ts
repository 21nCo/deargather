import { useCountdown } from '#lib/invitation/countdown.svelte.ts';
import { calendarEntry } from '#lib/invitation/calendar.ts';
import { locale, OCCASION_HEADINGS_WITHOUT_NAME, occasionHeading, tx, ui } from '#lib/invitation/i18n.ts';
import { countdownTarget, eventStart, mainEvent, sortedEvents } from '#lib/invitation/time.ts';
import { venueCity } from '#lib/invitation/venue.ts';
import { isCoupleOccasion, type Asset, type InvitationEvent, type LocalizedText } from '#lib/invitation/schema.ts';
import type { TemplateProps } from '../types';

/**
 * Everything a template derives from the invitation data, shared so each template only
 * decides how things look. Create it once in a template's script: `const v = new InvitationView(() => props)`.
 */
export class InvitationView {
	#props: () => TemplateProps;

	constructor(props: () => TemplateProps) {
		this.#props = props;
	}
	// $derived is lazy, so fields below only read props after the constructor has run.
	#get() {
		return this.#props();
	}

	c = $derived(this.#get().content);
	lang = $derived(this.#get().lang);
	slug = $derived(this.#get().slug);
	fallback = $derived(this.c.languages.default);
	loc = $derived(locale(this.lang, this.c.region));
	tz = $derived(this.c.timezone);

	/** Localized text in the current language, falling back to the invitation's default. */
	t = (value: LocalizedText | undefined): string => tx(value, this.lang, this.fallback);

	p1 = $derived(this.c.hosts.partner1);
	p2 = $derived(this.c.hosts.partner2);
	people = $derived([this.p1, this.p2].filter((p) => !!p));
	name1 = $derived(this.t(this.p1.name).trim());
	name2 = $derived(this.p2 ? this.t(this.p2.name).trim() : '');
	hasNames = $derived(Boolean(this.name1 || this.name2));
	coupleNames = $derived([this.name1, this.name2].filter(Boolean).join(' & '));
	monogram = $derived(
		this.c.hosts.monogram?.trim() ||
			[this.name1, this.name2]
				.filter(Boolean)
				.map((n) => n.trim().charAt(0).toUpperCase())
				.join(' & ')
	);

	/** The invocation line shows only while an invocation is chosen. */
	invocation = $derived(this.c.invocation.kind === 'none' ? '' : this.t(this.c.invocation.text));
	occasionLine = $derived.by(() => {
		if (!this.hasNames) {
			const standalone = OCCASION_HEADINGS_WITHOUT_NAME[this.c.occasion];
			if (standalone) return standalone;
		}
		return occasionHeading(this.c.occasion, this.lang);
	});
	peopleHeading = $derived(
		ui(isCoupleOccasion(this.c.occasion) || this.c.occasion === 'celebration' ? 'theCouple' : 'celebratedPeople', this.lang)
	);

	events = $derived(sortedEvents(this.c));
	main = $derived(mainEvent(this.c));
	venues = $derived(new Map(this.c.venues.map((v) => [v.id, v])));
	venueOf = (e: InvitationEvent) => (e.venueId ? this.venues.get(e.venueId) : undefined);
	mainVenue = $derived(this.venueOf(this.main));
	city = $derived(this.mainVenue ? venueCity(this.t(this.mainVenue.city), this.t(this.mainVenue.address)) : '');

	// Before mount the countdown targets the main event; afterwards it follows countdownTarget().
	countdown = useCountdown(() => eventStart(this.cdEvent, this.tz));
	#target = $derived(
		this.countdown.now ? countdownTarget(this.c, this.countdown.now) : { phase: 'before' as const, event: this.main }
	);
	phase = $derived(this.#target.phase);
	cdEvent = $derived(this.#target.event);

	/** Calendar entry for one event, titled with the couple's names. */
	calendar = (e: InvitationEvent) => {
		const v = this.venueOf(e);
		return calendarEntry(e, this.tz, {
			uidPrefix: this.slug,
			title: `${this.t(e.name)} · ${this.coupleNames}`,
			description: this.t(e.description),
			location: v ? `${this.t(v.name)}, ${this.t(v.address)}` : ''
		});
	};
}

/** Background music that starts when the guest opens the invitation (a user gesture). */
export class MusicPlayer {
	audio = $state<HTMLAudioElement>();
	playing = $state(false);

	play(volume = 0.55) {
		if (!this.audio) return;
		this.audio.volume = volume;
		this.audio.play().then(
			() => (this.playing = true),
			() => (this.playing = false)
		);
	}

	toggle = () => {
		if (!this.audio) return;
		if (this.audio.paused) this.play(this.audio.volume || 0.55);
		else {
			this.audio.pause();
			this.playing = false;
		}
	};
}

export const focal = (a?: Asset) => (a?.focal ? `${a.focal.x}% ${a.focal.y}%` : '50% 50%');
export const pad = (n: number) => String(n).padStart(2, '0');
export const telHref = (phone: string) => `tel:${phone.replace(/[^\d+]/g, '')}`;
