import { describe, expect, it, vi } from 'vitest';
import { invitationContentSchema, LANGUAGES } from './schema.ts';
import { browserTimeZone, countdownTarget, eventEnd, eventPhase, eventStart, eventTimeLabels, formatEventDate, formatEventTime, mainEvent, wallTimeExists, zonedToUtc } from './time.ts';
import { calendarEntry, googleCalendarUrl, icsFile } from './calendar.ts';
import { splitDuration } from './countdown.svelte.ts';
import { guestLanguage, locale, tx, UI, ui } from './i18n.ts';
import { SEED_INVITATIONS } from '../server/seed.ts';
import { isValidSlug } from '../server/slugs.ts';

const minimal = {
	hosts: { partner1: { name: 'Zoya' }, partner2: { name: 'Daniel' } },
	events: [{ id: 'wedding', name: 'Wedding', date: '2027-01-10', start: '18:00' }]
};

describe('schema', () => {
	it('fills defaults for a minimal invitation', () => {
		const c = invitationContentSchema.parse(minimal);
		expect(c.languages).toEqual({ default: 'en', available: ['en'] });
		expect(c.timezone).toBe('Asia/Kolkata');
		expect(c.rsvp.enabled).toBe(true);
		expect(c.events[0].kind).toBe('other');
	});

	it('rejects events pointing at unknown venues', () => {
		const r = invitationContentSchema.safeParse({
			...minimal,
			events: [{ ...minimal.events[0], venueId: 'nowhere' }]
		});
		expect(r.success).toBe(false);
	});

	it('rejects duplicate event ids and a default language outside the available list', () => {
		expect(
			invitationContentSchema.safeParse({ ...minimal, events: [minimal.events[0], minimal.events[0]] }).success
		).toBe(false);
		expect(
			invitationContentSchema.safeParse({ ...minimal, languages: { default: 'te', available: ['en'] } }).success
		).toBe(false);
	});

	it.each(['wedding', 'engagement', 'celebration', 'birthday', 'baby-shower', 'bridal-shower', 'graduation'] as const)(
		'accepts %s as an occasion',
		(occasion) => expect(invitationContentSchema.parse({ ...minimal, occasion }).occasion).toBe(occasion)
	);

	it.each([
		'engagement', 'haldi', 'mehendi', 'sangeet', 'wedding', 'reception', 'ceremony', 'party', 'other',
		'rehearsal-dinner', 'cocktail-hour', 'brunch', 'shower', 'birthday', 'graduation'
	] as const)('accepts the %s event kind', (kind) => {
		const parsed = invitationContentSchema.parse({ ...minimal, events: [{ ...minimal.events[0], kind }] });
		expect(parsed.events[0].kind).toBe(kind);
	});

	it('parses every seed invitation', () => {
		for (const s of SEED_INVITATIONS) expect(invitationContentSchema.safeParse(s.content).success).toBe(true);
	});
});

describe('invitation region', () => {
	it('keeps the Indian sample date and time when stored content has no region', () => {
		const { region: _region, ...legacy } = SEED_INVITATIONS[0].content;
		const c = invitationContentSchema.parse(legacy);
		const event = mainEvent(c);
		const loc = locale('en', c.region);
		expect(c.region).toBe('IN');
		expect(formatEventDate(event, c.timezone, loc)).toMatchInlineSnapshot(`"Saturday, 13 February 2027"`);
		expect(formatEventTime(event, c.timezone, loc)).toMatchInlineSnapshot(`"9:42 am – 12:30 pm"`);
	});

	it('formats US English dates month first and uses uppercase day periods', () => {
		const c = invitationContentSchema.parse({
			...minimal,
			region: 'US',
			timezone: 'America/Chicago',
			events: [{ ...minimal.events[0], date: '2027-02-13', start: '19:00' }]
		});
		const event = mainEvent(c);
		const loc = locale('en', c.region);
		expect(formatEventDate(event, c.timezone, loc)).toBe('Saturday, February 13, 2027');
		expect(formatEventTime(event, c.timezone, loc)).toBe('7:00 PM');
		expect(locale('te', c.region)).toBe('te-IN');
		expect(invitationContentSchema.safeParse({ ...minimal, region: 'GB' }).success).toBe(false);
	});

	it('uses the region to choose guest RSVP wording', () => {
		expect(ui('rsvpErrorAnswer', 'en', 'US')).toBe('Please answer for each event.');
		expect(ui('rsvpErrorAnswer', 'en', 'IN')).toBe('Please answer for each function.');
		expect(ui('rsvpErrorAnswer', 'hi', 'US')).toBe(ui('rsvpErrorAnswer', 'hi', 'IN'));
		expect(ui('programme', 'en', 'US')).toBe('The Celebrations');
		expect(ui('rsvpBy', 'en', 'US')).toBe('Kindly respond by');
	});

	it('explains the phone number rule for the published invitation region', () => {
		const us = "Please enter a valid phone number (add the country code if it isn't a US number).";
		expect(ui('rsvpErrorPhone', 'en', 'US')).toBe(us);
		expect(ui('rsvpErrorPhone', 'bn', 'US')).toBe(us);
		expect(ui('rsvpErrorPhone', 'en', 'IN')).toBe('Please enter a valid phone number (add the country code if it is not Indian).');
		expect(ui('rsvpErrorPhone', 'hi', 'US')).toContain('अमेरिका');
		expect(ui('rsvpErrorPhone', 'te', 'US')).toContain('అమెరికా');
	});
});

describe('Spanish invitations', () => {
	it('accepts Spanish host content and offers Español in the language switcher', () => {
		const welcome = { en: 'Welcome', es: 'Qué alegría que nos acompañes' };
		const languages = { default: 'es', available: ['en', 'es'] };
		const content = invitationContentSchema.parse({ ...minimal, languages, welcome });
		expect(content.languages).toEqual(languages);
		expect(tx(content.welcome, 'es')).toBe(welcome.es);
		expect(LANGUAGES.es.native).toBe('Español');
	});

	it('has a nonempty Spanish translation for every invitation UI key', () => {
		for (const [key, entry] of Object.entries(UI)) {
			expect(entry.es?.trim(), key).toBeTruthy();
		}
		expect(ui('rsvpErrorPhone', 'es', 'US')).toContain('Estados Unidos');
		expect(ui('rsvpErrorPhone', 'es', 'IN')).toContain('India');
	});

	it('uses es-US for US invitations', () => {
		expect(locale('es', 'US')).toBe('es-US');
		expect(locale('es', 'IN')).toBe('es');
	});
});

describe('guest language selection', () => {
	const languages = { default: 'en', available: ['en', 'es', 'te'] } as const;

	it.each([
		{ query: null, preferred: ['es-MX'], expected: 'es' },
		{ query: null, preferred: ['fr'], expected: 'en' },
		{ query: null, preferred: ['fr', 'ES-mx', 'te-IN'], expected: 'es' },
		{ query: null, preferred: ['en-US', 'es-MX'], expected: 'en' },
		{ query: null, preferred: [], expected: 'en' },
		{ query: 'te', preferred: ['es-MX'], expected: 'te' },
		{ query: 'en', preferred: ['es-MX'], expected: 'en' },
		{ query: 'fr', preferred: ['es-MX'], expected: 'en' },
		{ query: '', preferred: ['es-MX'], expected: 'en' }
	])('uses $expected for ?lang=$query and browser preferences $preferred', ({ query, preferred, expected }) => {
		expect(guestLanguage({ ...languages, available: [...languages.available] }, query, preferred)).toBe(expected);
	});
});

describe('time', () => {
	it('converts IST wall-clock time to UTC', () => {
		expect(zonedToUtc('2027-02-13', '09:42', 'Asia/Kolkata').toISOString()).toBe('2027-02-13T04:12:00.000Z');
	});

	it('handles zones with daylight saving', () => {
		expect(zonedToUtc('2027-07-01', '12:00', 'Europe/London').toISOString()).toBe('2027-07-01T11:00:00.000Z');
		expect(zonedToUtc('2027-01-01', '12:00', 'America/New_York').toISOString()).toBe('2027-01-01T17:00:00.000Z');
	});

	it('rolls an end time past midnight and defaults to three hours', () => {
		const e = { id: 'x', kind: 'party' as const, name: 'x', date: '2027-01-01', start: '20:00', end: '01:00' };
		expect(eventEnd(e, 'Asia/Kolkata').getTime() - eventStart(e, 'Asia/Kolkata').getTime()).toBe(5 * 3600_000);
		const { end: _end, ...open } = e;
		expect(eventEnd(open, 'Asia/Kolkata').getTime() - eventStart(open, 'Asia/Kolkata').getTime()).toBe(3 * 3600_000);
	});

	it('picks the main event: flagged, else wedding, else first', () => {
		const c = invitationContentSchema.parse({
			...minimal,
			events: [
				{ id: 'b', kind: 'reception', name: 'R', date: '2027-01-12', start: '19:00' },
				{ id: 'a', kind: 'haldi', name: 'H', date: '2027-01-09', start: '10:00' },
				{ id: 'w', kind: 'wedding', name: 'W', date: '2027-01-10', start: '09:00' }
			]
		});
		expect(mainEvent(c).id).toBe('w');
		expect(mainEvent({ ...c, events: c.events.filter((e) => e.kind !== 'wedding') }).id).toBe('a');
	});
});

describe('venue and guest times', () => {
	const event = { id: 'wedding', kind: 'wedding' as const, name: 'Wedding', date: '2027-01-13', start: '19:00' };

	it('shows the existing time before mount and when the guest has the same offset', () => {
		expect(eventTimeLabels(event, 'America/Chicago', 'en-US')).toEqual({ venueTime: '7:00 PM' });
		expect(eventTimeLabels(event, 'America/Chicago', 'en-US', 'America/Chicago')).toEqual({ venueTime: '7:00 PM' });
		expect(eventTimeLabels(event, 'America/Chicago', 'en-US', 'US/Central')).toEqual({ venueTime: '7:00 PM' });
	});

	it('ignores an unknown browser time zone', () => {
		const options = Intl.DateTimeFormat().resolvedOptions();
		const formatter = vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({
			...options, timeZone: 'Etc/Unknown'
		});
		try {
			expect(browserTimeZone()).toBeUndefined();
		} finally {
			formatter.mockRestore();
		}
	});

	it.each([
		['2027-01-13', 'CST'],
		['2027-07-13', 'CDT']
	])('uses the event date %s to choose the US offset and abbreviation', (date, abbreviation) => {
		expect(eventTimeLabels({ ...event, date }, 'America/Chicago', 'en-US', 'America/New_York')).toEqual({
			venueTime: `7:00 PM ${abbreviation}`,
			guestTime: '8:00 PM'
		});
	});

	it('labels IST for a guest in Los Angeles and includes a changed local date', () => {
		expect(eventTimeLabels(event, 'Asia/Kolkata', 'en-US', 'America/Los_Angeles')).toEqual({
			venueTime: '7:00 PM IST', guestTime: '5:30 AM'
		});
		expect(eventTimeLabels(event, 'America/Chicago', 'en-US', 'Asia/Tokyo')).toEqual({
			venueTime: '7:00 PM CST', guestTime: 'Jan 14 · 10:00 AM'
		});
	});

	it('shows both guest dates when only the end of the range crosses midnight', () => {
		expect(eventTimeLabels({ ...event, start: '22:00', end: '23:30' }, 'America/Chicago', 'en-US', 'America/New_York'))
			.toEqual({ venueTime: '10:00 PM – 11:30 PM CST', guestTime: 'Jan 13 · 11:00 PM – Jan 14 · 12:30 AM' });
	});

	it('disambiguates both guest times across a daylight saving fall-back', () => {
		expect(eventTimeLabels(
			{ ...event, date: '2027-11-07', start: '05:45', end: '06:15' }, 'UTC', 'en-US', 'America/New_York'
		)).toEqual({ venueTime: '5:45 AM – 6:15 AM UTC', guestTime: '1:45 AM EDT – 1:15 AM EST' });
	});

	it('keeps UTC calendar exports correct on a US daylight saving transition day', () => {
		const entry = calendarEntry({ ...event, date: '2027-03-14', start: '18:00' }, 'America/Los_Angeles', {
			uidPrefix: 'test-invitation', title: 'Test wedding', description: '', location: ''
		});
		expect(new URL(googleCalendarUrl(entry)).searchParams.get('dates')).toBe('20270315T010000Z/20270315T040000Z');
		expect(icsFile([entry])).toContain('DTSTART:20270315T010000Z');
	});
});

describe('calendar', () => {
	const entry = {
		uid: 'k-m-wedding@deargather',
		title: 'Wedding, Meera & Karthik',
		description: 'Line one\nLine two; with commas, too',
		location: 'Sri Lakshmi Convention Hall, Kondapur',
		start: new Date('2027-02-13T04:12:00Z'),
		end: new Date('2027-02-13T07:00:00Z')
	};

	it('builds a Google Calendar link in UTC', () => {
		const url = new URL(googleCalendarUrl(entry));
		expect(url.searchParams.get('dates')).toBe('20270213T041200Z/20270213T070000Z');
		expect(url.searchParams.get('text')).toBe(entry.title);
	});

	it('writes a valid, escaped and folded ICS file', () => {
		const ics = icsFile([{ ...entry, description: 'తెలుగు '.repeat(30) }], new Date('2026-01-01T00:00:00Z'));
		expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
		expect(ics).toContain('DTSTART:20270213T041200Z');
		expect(ics).toContain('SUMMARY:Wedding\\, Meera & Karthik');
		for (const line of ics.split('\r\n')) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
		expect(icsFile([entry])).toContain('DESCRIPTION:Line one\\nLine two\\; with commas\\, too');
	});
});

describe('helpers', () => {
	it('splits a countdown', () => {
		expect(splitDuration(((2 * 24 + 3) * 3600 + 4 * 60 + 5) * 1000)).toEqual({
			days: 2,
			hours: 3,
			minutes: 4,
			seconds: 5,
			done: false
		});
		expect(splitDuration(-1).done).toBe(true);
	});

	it('resolves localized text with fallbacks', () => {
		expect(tx({ en: 'Hello', te: 'నమస్తే' }, 'te')).toBe('నమస్తే');
		expect(tx({ en: 'Hello' }, 'te')).toBe('Hello');
		expect(tx({ te: 'నమస్తే' }, 'hi', 'en')).toBe('నమస్తే');
		expect(tx('Plain', 'te')).toBe('Plain');
	});

	it('validates slugs', () => {
		expect(isValidSlug('sample-meera-weds-karthik')).toBe(true);
		for (const bad of ['dashboard', 'a', '-x', 'x-', 'Upper', 'a--b', 'mcp']) expect(isValidSlug(bad)).toBe(false);
	});
});

describe('content validation, DST and countdown phases', () => {
	it('rejects non-http map links, unknown time zones, impossible dates and repeated languages', () => {
		const venue = { id: 'v', name: 'V', address: 'A' };
		for (const mapsUrl of ['javascript:alert(1)', 'data:text/html,hi', 'ftp://example.com/x']) {
			expect(invitationContentSchema.safeParse({ ...minimal, venues: [{ ...venue, mapsUrl }] }).success).toBe(false);
		}
		expect(
			invitationContentSchema.safeParse({ ...minimal, venues: [{ ...venue, mapsUrl: 'https://maps.google.com/?q=x' }] })
				.success
		).toBe(true);
		expect(invitationContentSchema.safeParse({ ...minimal, timezone: 'Asia/Kolkatta' }).success).toBe(false);
		expect(
			invitationContentSchema.safeParse({ ...minimal, events: [{ ...minimal.events[0], date: '2027-02-30' }] }).success
		).toBe(false);
		expect(
			invitationContentSchema.safeParse({ ...minimal, languages: { default: 'en', available: ['en', 'te', 'en'] } })
				.success
		).toBe(false);
	});

	it('keeps wall-clock end times for overnight events across DST changes', () => {
		const spring = { id: 's', kind: 'party' as const, name: 's', date: '2027-03-13', start: '20:00', end: '04:00' };
		expect(eventEnd(spring, 'America/New_York').toISOString()).toBe('2027-03-14T08:00:00.000Z'); // 04:00 EDT
		const fall = { ...spring, date: '2027-11-06' };
		expect(eventEnd(fall, 'America/New_York').toISOString()).toBe('2027-11-07T09:00:00.000Z'); // 04:00 EST
	});

	it('reports before / today / after for the countdown', () => {
		const e = { id: 'w', kind: 'wedding' as const, name: 'W', date: '2027-02-13', start: '09:42', end: '12:30' };
		const tz = 'Asia/Kolkata';
		expect(eventPhase(e, tz, new Date('2027-02-13T04:00:00Z'))).toBe('before');
		expect(eventPhase(e, tz, new Date('2027-02-13T05:00:00Z'))).toBe('today');
		expect(eventPhase(e, tz, new Date('2027-02-13T15:00:00Z'))).toBe('today'); // 20:30 IST same day
		expect(eventPhase(e, tz, new Date('2027-02-14T00:00:00Z'))).toBe('after'); // 05:30 IST next day
	});
});

describe('clock changes and later functions', () => {
	it('rejects times skipped by a DST change, including overnight end times', () => {
		const base = { ...minimal, timezone: 'Europe/London' };
		const ev = (o: object) => ({ ...base, events: [{ id: 'e', name: 'E', ...o }] });
		expect(invitationContentSchema.safeParse(ev({ date: '2027-03-28', start: '01:30', end: '03:00' })).success).toBe(false);
		expect(invitationContentSchema.safeParse(ev({ date: '2027-03-27', start: '22:00', end: '01:30' })).success).toBe(false);
		expect(invitationContentSchema.safeParse(ev({ date: '2027-03-28', start: '03:00', end: '05:00' })).success).toBe(true);
		expect(wallTimeExists('2027-02-13', '09:42', 'Asia/Kolkata')).toBe(true);
	});

	it('keeps counting down to later functions after the main one', () => {
		const c = SEED_INVITATIONS[0].content; // wedding 13 Feb 09:42 (main), reception 14 Feb 19:00 IST
		expect(countdownTarget(c, new Date('2027-02-10T00:00:00Z'))).toMatchObject({ phase: 'before', event: { id: 'wedding' } });
		expect(countdownTarget(c, new Date('2027-02-13T06:00:00Z'))).toMatchObject({ phase: 'today', event: { id: 'wedding' } });
		expect(countdownTarget(c, new Date('2027-02-14T03:00:00Z'))).toMatchObject({ phase: 'before', event: { id: 'reception' } });
		expect(countdownTarget(c, new Date('2027-02-14T14:00:00Z'))).toMatchObject({ phase: 'today', event: { id: 'reception' } });
		expect(countdownTarget(c, new Date('2027-02-15T00:00:00Z')).phase).toBe('after');
	});
});

describe('malformed dates and times', () => {
	it('reports malformed dates and times as validation errors instead of throwing', () => {
		for (const ev of [
			{ date: '', start: '10:00' },
			{ date: 'not-a-date', start: '10:00' },
			{ date: '2027-01-01', start: 'aa:bb' },
			{ date: '2027-01-01', start: '10:00', end: '25:99' }
		]) {
			const r = invitationContentSchema.safeParse({ ...minimal, events: [{ id: 'e', name: 'E', ...ev }] });
			expect(r.success).toBe(false);
		}
	});
});

describe('same-day functions', () => {
	it('prefers the running or main function over an earlier one on the same day', () => {
		const c = invitationContentSchema.parse({
			...minimal,
			events: [
				{ id: 'haldi', kind: 'haldi', name: 'Haldi', date: '2027-02-13', start: '07:00', end: '08:30' },
				{ id: 'wedding', kind: 'wedding', name: 'Wedding', date: '2027-02-13', start: '09:42', end: '12:30' }
			]
		});
		// 10:30 IST and 15:00 IST on the wedding day
		expect(countdownTarget(c, new Date('2027-02-13T05:00:00Z')).event.id).toBe('wedding');
		expect(countdownTarget(c, new Date('2027-02-13T09:30:00Z')).event.id).toBe('wedding');
		// 07:30 IST: haldi running, wedding not started yet → still counting down to the wedding
		expect(countdownTarget(c, new Date('2027-02-13T02:00:00Z'))).toMatchObject({ phase: 'before', event: { id: 'wedding' } });
	});
});
