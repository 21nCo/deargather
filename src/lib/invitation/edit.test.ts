import { describe, expect, it } from 'vitest';
import { issueLabel, move, newEvent, newVenue, removeVenue, textIn, toLocalizedObjects, withText } from './edit.ts';
import { designSchema, EVENT_KINDS, INVOCATIONS, invitationContentSchema, TEMPLATE_IDS, type Design, type InvitationContent } from './schema.ts';
import { SEED_INVITATIONS } from '../server/seed.ts';
import { getOwnedInvitation, saveDraft, starterContent } from '../server/invitations.ts';
import { getDb } from '../server/db/client.ts';
import { invitations } from '../server/db/app-schema.ts';
import { migratedD1 } from '../server/test-d1.ts';
import { TEMPLATES } from '../templates/registry.ts';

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

describe('invitations saved before the editor wording became neutral', () => {
	const MEALS = [['Vegetarian', 'Non-vegetarian', 'Jain'], ['Chicken', 'Fish', 'Vegetarian']];
	const content = (kind: string, invocation: string, mealOptions: string[]) => ({
		version: 1,
		region: 'IN',
		occasion: 'wedding',
		languages: { default: 'en', available: ['en', 'te'] },
		timezone: 'Asia/Kolkata',
		hosts: { partner1: { name: { en: 'Zoya' }, parents: { en: 'Daughter of Asha' } }, partner2: { name: { en: 'Daniel' } }, monogram: 'Z & D' },
		invocation: { kind: invocation, text: { en: 'A line' } },
		families: { blessings: { en: 'Asha\nRavi' }, invitedBy: { en: 'With love from both our families' } },
		story: [{ when: { en: 'Monsoon 2021' }, title: { en: 'We met' } }],
		events: [{ id: 'first', kind, name: { en: 'First', te: 'మొదటి' }, date: '2027-01-10', start: '18:00' }],
		venues: [{ id: 'hall', name: { en: 'Hall' }, address: { en: 'Kondapur' }, city: { en: 'Hyderabad' } }],
		gallery: [],
		closing: { signoff: { en: 'Zoya & Daniel' } },
		rsvp: { enabled: true, allowPlusOnes: true, maxPlusOnes: 4, mealOptions },
		contacts: [{ name: 'Asha', role: "Zoya's mother", phone: '+91 …' }]
	});
	const design = (template: (typeof TEMPLATE_IDS)[number]) => ({ template, palette: TEMPLATES[template].palettes[0].id, animations: 'full' });

	it('keeps every event type and invocation when the editor loads and saves them unchanged', async () => {
		const d1 = await migratedD1();
		await d1.prepare("INSERT INTO authfn_users (id, primary_email, created_at, updated_at) VALUES ('test-host', 'host@example.test', 0, 0)").run();
		const db = getDb(d1);
		const at = new Date('2026-12-01T00:00:00.000Z');
		let checked = 0;
		for (const kind of EVENT_KINDS) {
			for (const invocation of INVOCATIONS) {
				const id = `${kind}--${invocation}`;
				const stored = {
					content: content(kind, invocation, MEALS[checked % MEALS.length]),
					design: design(TEMPLATE_IDS[checked % TEMPLATE_IDS.length])
				} as unknown as { content: InvitationContent; design: Design };
				await db.insert(invitations).values({ id, ownerId: 'test-host', slug: id, title: id, ...stored, createdAt: at, updatedAt: at });

				// The editor loads the parsed row, edits a localized copy of it and sends that copy back as JSON.
				const row = (await getOwnedInvitation(db, id, 'test-host'))!;
				const sent = JSON.parse(JSON.stringify(toLocalizedObjects(structuredClone(invitationContentSchema.parse(row.content)))));
				const saved = await saveDraft(
					db, id, 'test-host',
					{ title: row.title, content: invitationContentSchema.parse(sent), design: designSchema.parse(row.design), saveId: 'test-save' },
					row.updatedAt
				);
				expect(saved.ok).toBe(true);
				const after = (await getOwnedInvitation(db, id, 'test-host'))!;
				expect({ content: after.content, design: after.design }).toEqual(stored);
				checked++;
			}
		}
		expect(checked).toBe(EVENT_KINDS.length * INVOCATIONS.length);
	});

	it.each(TEMPLATE_IDS)('drafts and published pages with the %s template stay valid and unchanged', (template) => {
		expect(designSchema.parse(design(template))).toEqual(design(template));
		for (const kind of EVENT_KINDS) {
			for (const invocation of INVOCATIONS) {
				for (const meals of MEALS) {
					expect(invitationContentSchema.parse(content(kind, invocation, meals))).toEqual(content(kind, invocation, meals));
				}
			}
		}
	});
});
