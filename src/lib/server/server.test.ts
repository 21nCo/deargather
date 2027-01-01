import { describe, expect, it } from 'vitest';
import { DEFAULT_DESIGN, baseSlug, createInvitation, draftBytes, getOwnedInvitation, getPublishedBySlug, slugify, starterContent } from './invitations.ts';
import { getDb } from './db/client.ts';
import { invitations } from './db/app-schema.ts';
import { migratedD1 } from './test-d1.ts';
import { safeNext } from './auth.ts';
import { signInMessage } from './mail.ts';
import { designSchema, EVENT_KINDS, invitationContentSchema, INVOCATIONS, isCoupleOccasion, OCCASIONS, TEMPLATE_IDS } from '../invitation/schema.ts';
import { isValidSlug } from './slugs.ts';

async function hostDb() {
	const d1 = await migratedD1();
	await d1.prepare("INSERT INTO authfn_users (id, primary_email, created_at, updated_at) VALUES ('u1', 'a@example.com', 0, 0)").run();
	return { db: getDb(d1) };
}

describe('slugs for new invitations', () => {
	it('builds readable ASCII slugs', () => {
		expect(baseSlug({ partner1: 'Meera', partner2: 'Arjun' })).toBe('meera-weds-arjun');
		expect(baseSlug({ partner1: 'Zoë Ann', partner2: "D'Souza" })).toBe('zoe-ann-weds-d-souza');
		expect(baseSlug({ partner1: 'Meera', partner2: '' })).toBe('meera');
	});

	it('uses a wedding-style slug for an engagement with two people', () => {
		expect(baseSlug({ partner1: 'Avery', partner2: 'Jordan', occasion: 'engagement' }))
			.toBe('avery-weds-jordan');
	});

	it.each(['birthday', 'baby-shower', 'bridal-shower', 'graduation', 'celebration'] as const)(
		'uses the name and occasion for %s',
		(occasion) => expect(baseSlug({ partner1: 'Avery', partner2: 'Jordan', occasion }))
			.toBe(`avery-${occasion}`)
	);

	it('uses the available name over digits left over from a non-Latin name', () => {
		expect(baseSlug({ partner1: 'ఆవెరీ 18', partner2: 'Jordan', occasion: 'birthday' }))
			.toBe('jordan-birthday');
		expect(baseSlug({ partner1: 'ఆవెరీ 18', partner2: '', occasion: 'birthday' }))
			.toBe('invitation-birthday');
	});

	it('falls back when names have no Latin letters', () => {
		expect(slugify('మీరా')).toBe('');
		expect(baseSlug({ partner1: 'మీరా', partner2: 'కార్తీక్' })).toBe('invitation');
		expect(isValidSlug('invitation')).toBe(true);
	});

	it('keeps slugs within limits', () => {
		const s = slugify('A'.repeat(100));
		expect(s.length).toBeLessThanOrEqual(40);
	});
});

describe('starter content', () => {
	it('is valid and has one main wedding function on the chosen date', () => {
		const c = starterContent({ partner1: 'Meera', partner2: 'Arjun', date: '2027-03-20' });
		expect(invitationContentSchema.safeParse(c).success).toBe(true);
		expect(c.events).toHaveLength(1);
		expect(c.events[0]).toMatchObject({ kind: 'wedding', main: true, date: '2027-03-20' });
	});

	describe.each([
		{ region: 'IN', timezone: 'Asia/Kolkata', start: '10:00', meals: ['Vegetarian', 'Non-vegetarian', 'Vegan'] },
		{ region: 'US', timezone: 'America/Chicago', start: '17:00', meals: ['Chicken', 'Fish', 'Vegetarian'] }
	] as const)('$region starter defaults', ({ region, timezone, start, meals }) => {
		it.each([
			['wedding', 'wedding', 'Wedding', "We can't wait to celebrate with you."],
			['engagement', 'engagement', 'Engagement', "We'd love for you to join us."],
			['birthday', 'birthday', 'Birthday', 'Come celebrate with us.'],
			['baby-shower', 'shower', 'Baby shower', "We'd love for you to join us."],
			['bridal-shower', 'shower', 'Bridal shower', "We'd love for you to join us."],
			['graduation', 'graduation', 'Graduation', 'Help us celebrate this milestone.'],
			['celebration', 'party', 'Celebration', 'Come celebrate with us.']
		] as const)('starts a valid %s draft', (occasion, kind, name, welcome) => {
			const date = '2027-06-12';
			const c = starterContent({ partner1: 'Avery', partner2: '', date, occasion, region, timezone });
			expect(invitationContentSchema.parse(c)).toEqual(c);
			expect(c).toMatchObject({ occasion, region, timezone });
			expect(c.events).toEqual([{ id: occasion, kind, name, date, main: true, start }]);
			expect(c.rsvp.mealOptions).toEqual(meals);
			expect(c.welcome).toBe(welcome);
		});
	});

	it('starts the full neutral wedding draft outside the US', () => {
		const c = starterContent({ partner1: 'Avery', partner2: 'Jordan', date: '2027-06-12' });
		const neutral = invitationContentSchema.parse({
			occasion: 'wedding',
			timezone: 'Asia/Kolkata',
			hosts: { partner1: { name: 'Avery' }, partner2: { name: 'Jordan' } },
			welcome: "We can't wait to celebrate with you.",
			families: { invitedBy: 'Together with their families' },
			events: [{ id: 'wedding', kind: 'wedding', main: true, name: 'Wedding', date: '2027-06-12', start: '10:00' }],
			rsvp: { mealOptions: ['Vegetarian', 'Non-vegetarian', 'Vegan'] },
			closing: { signoff: 'Avery & Jordan' }
		});
		expect(c).toEqual(neutral);
	});

	it('works with a single host', () => {
		const c = starterContent({ partner1: 'Meera', partner2: '', date: '2027-03-20' });
		expect(c.hosts.partner2).toBeUndefined();
	});

	it.each([
		['America/Chicago', 'America/Chicago'],
		['not-a-time-zone', 'Asia/Kolkata'],
		[undefined, 'Asia/Kolkata']
	])('picks a valid time zone for %s', (timezone, expected) => {
		const c = starterContent({ partner1: 'Leila', partner2: '', date: '2027-02-13', timezone });
		expect(c.timezone).toBe(expected);
	});

	it('keeps the legacy content allowance in both regions', () => {
		const { region: _region, ...content } = starterContent({ partner1: 'Leila', partner2: '', date: '2027-02-13' });
		const draft = { title: 'Test invitation', content, design: DEFAULT_DESIGN };
		const bytes = new TextEncoder().encode(JSON.stringify(draft)).byteLength;
		expect(draftBytes({ ...draft, content: { ...content, region: 'US' } })).toBe(bytes);
		expect(draftBytes({ ...draft, content: { ...content, region: 'IN' } })).toBe(bytes);
	});
});

describe('neutral starting content', () => {
	const cases = OCCASIONS.flatMap((occasion) => (['IN', 'US'] as const).map((region) => ({ occasion, region })));

	it.each(cases)('a saved $occasion draft in $region starts neutral', async ({ occasion, region }) => {
		const { db } = await hostDb();
		const { id } = await createInvitation(db, 'u1', { partner1: 'Avery', partner2: 'Jordan', date: '2027-06-12', occasion, region });
		const { content } = (await getOwnedInvitation(db, id, 'u1'))!;
		expect(content.invocation).toEqual({ kind: 'none' });
		expect(content.families).toEqual(isCoupleOccasion(occasion) ? { invitedBy: 'Together with their families' } : undefined);
		expect(content.welcome).toBe(starterContent({ partner1: 'Avery', partner2: '', date: '2027-06-12', occasion, region: 'US' }).welcome);
		expect(content.rsvp.mealOptions).toEqual(region === 'US' ? ['Chicken', 'Fish', 'Vegetarian'] : ['Vegetarian', 'Non-vegetarian', 'Vegan']);
		expect(JSON.stringify(content)).not.toMatch(/two families|bless|jain|halal|kosher/i);
	});
});

describe('invitations stored before the neutral start', () => {
	const stored = {
		version: 1 as const,
		region: 'IN' as const,
		occasion: 'wedding' as const,
		languages: { default: 'en' as const, available: ['en' as const] },
		timezone: 'Asia/Kolkata',
		hosts: { partner1: { name: 'Avery' }, partner2: { name: 'Jordan' } },
		welcome: 'Two families, one celebration. We would love for you to be there.',
		story: [],
		events: EVENT_KINDS.map((kind) => ({ id: kind, kind, name: kind, date: '2027-06-12', start: '10:00' })),
		venues: [],
		gallery: [],
		closing: { signoff: 'Avery & Jordan' },
		rsvp: { enabled: true, allowPlusOnes: true, maxPlusOnes: 4, mealOptions: ['Vegetarian', 'Non-vegetarian', 'Jain'] },
		contacts: []
	};

	it.each(TEMPLATE_IDS)('%s drafts and published pages keep their values', async (template) => {
		const { db } = await hostDb();
		const design = { template, animations: 'full' as const };
		for (const kind of INVOCATIONS) {
			const content = { ...stored, invocation: { kind } };
			const at = new Date('2026-12-01T00:00:00Z');
			await db.insert(invitations).values({
				id: `old-${kind}`, ownerId: 'u1', slug: `old-${kind}`, title: 'Avery & Jordan', design, content,
				publishedDesign: design, publishedContent: content, publishedAt: at, publishedVersion: at, createdAt: at, updatedAt: at
			});
			const row = (await getOwnedInvitation(db, `old-${kind}`, 'u1'))!;
			expect(invitationContentSchema.parse(row.content)).toEqual(content);
			expect(designSchema.parse(row.design)).toEqual(design);
			expect(await getPublishedBySlug(db, `old-${kind}`)).toMatchObject({ content, design });
		}
	});

	it('reads the same meal choices as before when none were saved', () => {
		const { rsvp: _rsvp, ...noRsvp } = stored;
		const { mealOptions, ...noMeals } = stored.rsvp;
		expect(invitationContentSchema.parse(noRsvp).rsvp).toEqual(stored.rsvp);
		expect(invitationContentSchema.parse({ ...stored, rsvp: noMeals }).rsvp.mealOptions).toEqual(mealOptions);
	});
});

describe('post-sign-in redirects', () => {
	it('allows only same-site paths', () => {
		expect(safeNext('/dashboard/abc')).toBe('/dashboard/abc');
		for (const bad of ['https://evil.example', '//evil.example', '/\\evil.example', 'javascript:alert(1)', '']) {
			expect(safeNext(bad, '/dashboard')).toBe('/dashboard');
		}
	});
});

describe('sign-in email', () => {
	it('includes the code and link, escaped in HTML', () => {
		const m = signInMessage({ to: 'a@b.c', code: '123456', link: 'https://x.test/login/verify#email=a&code=1"><script>' });
		expect(m.subject).toContain('123456');
		expect(m.text).toContain('https://x.test/login/verify#');
		expect(m.html).not.toContain('"><script>');
		expect(m.html).toContain('&quot;&gt;&lt;script&gt;');
	});
});

describe('redirects and long-name slugs', () => {
	it('rejects redirects that browsers would turn into another origin', async () => {
		const { safeNext: shared } = await import('../redirect.ts');
		for (const bad of ['/\t/evil.example', '/\n/evil.example', '/\r/evil.example', '/%09/evil.example'.replace('%09', '\t'), '/\\/evil.example', '/x\\y']) {
			expect(shared(bad, '/dashboard')).toBe('/dashboard');
		}
		expect(shared('/dashboard/abc?x=1#y')).toBe('/dashboard/abc?x=1#y');
		expect(safeNext).toBe(shared);
	});

	it('keeps slugs for long names within the public route limit', async () => {
		const { randomSlug } = await import('./invitations.ts');
		const base = baseSlug({ partner1: 'Venkata Sai Lakshmi Narasimha', partner2: 'Mohammed Abdul Rahman Yusuf Ali' });
		expect(base.length).toBeLessThanOrEqual(56);
		expect(isValidSlug(base)).toBe(true);
		expect(isValidSlug(randomSlug(base))).toBe(true);
		expect(isValidSlug(randomSlug('x'.repeat(80)))).toBe(true);
	});
});

describe('redirect normalisation, wrapped errors and atomic counters', () => {
	it('rejects dot-segment paths that normalise to another origin', async () => {
		const { safeNext: s } = await import('../redirect.ts');
		for (const bad of ['/.//evil.example', '/a/..//evil.example', '/%2e//evil.example', '/./../..//evil.example']) {
			expect(s(bad, '/dashboard')).toBe('/dashboard');
		}
		expect(s('/a/./b/../c')).toBe('/a/c');
	});

	it('finds unique violations wrapped by drizzle', async () => {
		const { isUniqueViolation } = await import('./invitations.ts');
		const d1 = new Error('D1_ERROR: UNIQUE constraint failed: invitations.slug: SQLITE_CONSTRAINT');
		const wrapped = Object.assign(new Error('Failed query: insert into "invitations" …'), { cause: d1 });
		expect(isUniqueViolation(wrapped)).toBe(true);
		expect(isUniqueViolation(new Error('Failed query', { cause: new Error('no such table') }))).toBe(false);
	});

	it('counts sign-in attempts atomically per window in SQLite', async () => {
		const { hit } = await import('./limits.ts');
		// node:sqlite (Node 22+) stands in for D1; typed loosely since the app builds without Node types.
		const sqliteModule: string = 'node:sqlite';
		const { DatabaseSync } = (await import(/* @vite-ignore */ sqliteModule)) as {
			DatabaseSync: new (path: string) => { exec(sql: string): void; prepare(sql: string): { get(...v: (string | number)[]): unknown } };
		};
		const sqlite = new DatabaseSync(':memory:');
		sqlite.exec('CREATE TABLE rate_limits (key text PRIMARY KEY NOT NULL, window_start integer NOT NULL, count integer NOT NULL)');
		// Minimal D1-shaped adapter over node:sqlite.
		const db = {
			prepare: (sql: string) => ({
				bind: (...values: unknown[]) => ({
					first: async <T>() => (sqlite.prepare(sql).get(...(values as (string | number)[])) ?? null) as T | null
				})
			})
		};
		const t0 = 1_800_000_000_000;
		const results = await Promise.all(Array.from({ length: 12 }, () => hit(db, 'otp-verify:a@b.c', 10, 600, t0)));
		expect(results.map((r) => r.count).sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
		expect(results.filter((r) => r.allowed)).toHaveLength(10);
		// Other keys are independent; the window resets after it ends.
		expect((await hit(db, 'otp-verify:x@y.z', 10, 600, t0)).count).toBe(1);
		expect(await hit(db, 'otp-verify:a@b.c', 10, 600, t0 + 600_000)).toEqual({ allowed: true, count: 1 });
		expect((await hit(db, 'otp-verify:a@b.c', 10, 600, t0 + 600_001)).count).toBe(2);
	});
});

describe('limit key hashing and expiry sweep', () => {
	it('hashes limit keys and sweeps expired windows', async () => {
		const { limitKey, hit, sweep } = await import('./limits.ts');
		const key = await limitKey('otp-send', 'a@b.c');
		expect(key).toMatch(/^otp-send:[0-9a-f]{64}$/);
		expect(key).not.toContain('a@b.c');
		expect(await limitKey('otp-send', 'a@b.c')).toBe(key);
		expect(await limitKey('otp-verify', 'a@b.c')).not.toBe(key);

		const sqliteModule: string = 'node:sqlite';
		const { DatabaseSync } = (await import(/* @vite-ignore */ sqliteModule)) as {
			DatabaseSync: new (path: string) => {
				exec(sql: string): void;
				prepare(sql: string): { get(...v: (string | number)[]): unknown };
			};
		};
		const sqlite = new DatabaseSync(':memory:');
		sqlite.exec('CREATE TABLE rate_limits (key text PRIMARY KEY NOT NULL, window_start integer NOT NULL, count integer NOT NULL)');
		const db = {
			prepare: (sql: string) => ({
				bind: (...values: unknown[]) => ({
					first: async <T>() => (sqlite.prepare(sql).get(...(values as (string | number)[])) ?? null) as T | null
				})
			})
		};
		const t0 = 1_800_000_000_000;
		await hit(db, 'old', 5, 600, t0);
		await hit(db, 'fresh', 5, 600, t0 + 3_000_000);
		await sweep(db, 3600, t0 + 3_700_000);
		const rows = sqlite.prepare('SELECT group_concat(key) AS k FROM rate_limits').get() as { k: string };
		expect(rows.k).toBe('fresh');
	});
});

describe('IPv6 rate-limit buckets', () => {
	it('buckets IPv6 clients by /64 and IPv4 by address', async () => {
		const { ipBucket } = await import('./limits.ts');
		expect(ipBucket('2001:db8:1:2:aaaa:bbbb:cccc:dddd')).toBe('2001:db8:1:2::/64');
		expect(ipBucket('2001:0db8:0001:0002::1')).toBe('2001:db8:1:2::/64');
		expect(ipBucket('2001:db8:1:2::ffff')).toBe(ipBucket('2001:db8:1:2:1:2:3:4'));
		expect(ipBucket('2001:db8::1')).toBe('2001:db8:0:0::/64');
		expect(ipBucket('::1')).toBe('0:0:0:0::/64');
		expect(ipBucket('::ffff:203.0.113.9')).toBe('203.0.113.9');
		expect(ipBucket('203.0.113.9')).toBe('203.0.113.9');
		expect(ipBucket(null)).toBe('unknown');
		expect(ipBucket('2001:DB8:1:2::1')).toBe('2001:db8:1:2::/64');
	});
});

describe('public title and unpublished changes', () => {
	it('builds the public title from published content', async () => {
		const { publicTitle, hasUnpublishedChanges } = await import('./invitations.ts');
		const c = starterContent({ partner1: 'Meera', partner2: 'Arjun', date: '2027-03-20' });
		expect(publicTitle(c)).toBe('Meera & Arjun');
		// A stale headline never overrides the current names.
		const renamed = { ...c, headline: { en: 'Meera & Arjun' }, hosts: { ...c.hosts, partner2: { name: { en: 'Karthik' } } } };
		expect(publicTitle(renamed)).toBe('Meera & Karthik');
		expect(publicTitle({ ...c, hosts: { partner1: c.hosts.partner1 } })).toBe('Meera');
		const t = new Date('2027-01-01T00:00:00Z');
		expect(hasUnpublishedChanges({ updatedAt: t, publishedVersion: t, publishedAt: t })).toBe(false);
		expect(hasUnpublishedChanges({ updatedAt: new Date(t.getTime() + 1), publishedVersion: t, publishedAt: t })).toBe(true);
		expect(hasUnpublishedChanges({ updatedAt: t, publishedVersion: null, publishedAt: null })).toBe(false);
	});
});
