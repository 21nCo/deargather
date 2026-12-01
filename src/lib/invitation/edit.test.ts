import { describe, expect, it } from 'vitest';
import { issueLabel, move, newEvent, newVenue, removeVenue, textIn, toLocalizedObjects, withText } from './edit.ts';
import { invitationContentSchema } from './schema.ts';
import { SEED_INVITATIONS } from '../server/seed.ts';
import { starterContent } from '../server/invitations.ts';

describe('localized editing', () => {
	it('reads exactly one language', () => {
		expect(textIn({ en: 'Hi', te: 'నమస్తే' }, 'te', 'en')).toBe('నమస్తే');
		expect(textIn({ en: 'Hi' }, 'te', 'en')).toBe('');
		expect(textIn('Hi', 'en', 'en')).toBe('Hi');
		expect(textIn('Hi', 'te', 'en')).toBe('');
	});

	it('always writes per-language objects', () => {
		expect(withText(undefined, 'en', 'Hi', 'en')).toEqual({ en: 'Hi' });
		expect(withText('Hi', 'te', 'నమస్తే', 'en')).toEqual({ en: 'Hi', te: 'నమస్తే' });
		expect(withText({ en: 'Hi', te: 'x' }, 'te', '  ', 'en')).toEqual({ en: 'Hi' });
		expect(withText({ en: 'Hi' }, 'en', '', 'en')).toBeUndefined();
		expect(withText({ en: 'Hi' }, 'en', '', 'en', true)).toEqual({});
	});

	it('converts every localized field and keeps the content valid', () => {
		for (const c of [starterContent({ partner1: 'A', partner2: 'B', date: '2027-01-01' }), structuredClone(SEED_INVITATIONS[0].content)]) {
			const converted = toLocalizedObjects(structuredClone(c));
			expect(invitationContentSchema.safeParse(converted).success).toBe(true);
			expect(typeof converted.hosts.partner1.name).toBe('object');
			expect(typeof converted.events[0].name).toBe('object');
			for (const v of converted.venues) expect(typeof v.address).toBe('object');
			for (const s of converted.story) expect(typeof s.title).toBe('object');
		}
	});

	it('keeps text when the default language changes', () => {
		const c = starterContent({ partner1: 'Meera', partner2: 'Arjun', date: '2027-01-01' });
		c.venues = [{ id: 'sparrow-hall', name: 'Sparrow Hall', address: '123 Sparrow Ln, Larkswell, TX 78701', city: 'Larkswell' }];
		toLocalizedObjects(c);
		c.languages = { default: 'te', available: ['en', 'te'] };
		expect(textIn(c.hosts.partner1.name, 'en', 'te')).toBe('Meera');
		expect(textIn(c.venues[0].city, 'en', 'te')).toBe('Larkswell');
		expect(textIn(c.venues[0].city, 'te', 'te')).toBe('');
	});
});

describe('list editing', () => {
	it('adds functions and venues with unique ids and valid shapes', () => {
		const c = toLocalizedObjects(starterContent({ partner1: 'A', partner2: 'B', date: '2027-01-01' }));
		const e1 = newEvent(c, 'wedding');
		expect(e1.id).toBe('wedding-2');
		c.events.push(e1);
		c.events.push(newEvent(c));
		c.events.push(newEvent(c));
		expect(new Set(c.events.map((e) => e.id)).size).toBe(c.events.length);
		const v = newVenue(c);
		c.venues.push(v);
		c.events[0].venueId = v.id;
		expect(invitationContentSchema.safeParse(c).success).toBe(true);
		removeVenue(c, v.id);
		expect(c.venues).toHaveLength(0);
		expect(c.events[0].venueId).toBeUndefined();
		expect(invitationContentSchema.safeParse(c).success).toBe(true);
	});

	it('moves items within bounds', () => {
		const l = [1, 2, 3];
		move(l, 0, -1);
		move(l, 2, 1);
		expect(l).toEqual([1, 2, 3]);
		move(l, 0, 1);
		expect(l).toEqual([2, 1, 3]);
	});

	it('labels validation paths for people', () => {
		expect(issueLabel(['events', 1, 'date'])).toBe('Events › 2 › Date');
		expect(issueLabel(['hosts', 'partner1', 'name'], "Who we're celebrating"))
			.toBe("Who we're celebrating › First name › Name");
		expect(issueLabel(['venues', 0, 'mapsUrl'])).toBe('Venues › 1 › Map link');
		expect(issueLabel(['design', 'theme', 'colors', 'text'])).toBe('Design › Theme › Colours › Text');
		expect(issueLabel(['design', 'theme', 'fonts', 'body'])).toBe('Design › Theme › Fonts › Text font');
		expect(issueLabel(['story', 0, 'body'])).toBe('Story › 1 › body');
	});
});
