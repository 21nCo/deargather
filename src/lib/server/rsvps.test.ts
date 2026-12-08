import { describe, expect, it } from 'vitest';
import { getDb } from './db/client.ts';
import { createInvitation, deleteInvitation } from './invitations.ts';
import {
	alternateLocalPhone,
	countRsvps,
	deleteOwnRsvp,
	deleteRsvp,
	displayPhone,
	listRsvpAnswersForOwner,
	listRsvps,
	normalizePhone,
	partyAt,
	ownRsvp,
	rsvpCsv,
	rsvpOpen,
	rsvpRevision,
	saveRsvp,
	summarize,
	validateRsvp,
	type RsvpBody
} from './rsvps.ts';
import { migratedD1 } from './test-d1.ts';
import { invitationContentSchema, type InvitationContent } from '../invitation/schema.ts';
import { starterContent } from './invitations.ts';
import type { RsvpRow } from './db/app-schema.ts';

function content(overrides: Partial<InvitationContent['rsvp']> = {}): InvitationContent {
	const base = starterContent({ partner1: 'Meera', partner2: 'Karthik', date: '2027-02-13' });
	return invitationContentSchema.parse({
		...base,
		events: [
			{ id: 'sangeet', kind: 'sangeet', name: 'Sangeet', date: '2027-02-12', start: '19:00' },
			{ id: 'wedding', kind: 'wedding', name: 'Wedding', date: '2027-02-13', start: '10:00', main: true }
		],
		rsvp: { ...base.rsvp, ...overrides }
	});
}

const body = (over: Partial<RsvpBody> = {}): RsvpBody => ({
	name: 'Asha Mary',
	phone: '98765 43210',
	events: { sangeet: 2, wedding: 3 },
	meal: 'Vegetarian',
	...over
});

describe('phone numbers', () => {
	it('reads Indian numbers in the usual ways', () => {
		for (const p of ['9876543210', '91 98765 43210', '919876543210', '98765 43210', '098765-43210', '+91 98765 43210', '0091 9876543210', '(+91) 98765-43210']) {
			expect(normalizePhone(p), p).toBe('+919876543210');
		}
	});

	it('keeps other countries when the code is given', () => {
		expect(normalizePhone('+1 (415) 555-0100')).toBe('+14155550100');
		expect(normalizePhone('0044 20 7946 0958')).toBe('+442079460958');
	});

	it('refuses things that are not phone numbers', () => {
		for (const p of ['', '12345', '5876543210', 'call me', '+0 123 456 789', '9'.repeat(20), '+91 12345 67890']) {
			expect(normalizePhone(p), p).toBeUndefined();
		}
	});

	it.each([
		['(646) 555-0123', '+16465550123'],
		['415.555.0123', '+14155550123'],
		['1-415-555-0123', '+14155550123'],
		['+1 (415) 555-0123', '+14155550123'],
		['00 1 (415) 555-0123', '+14155550123'],
		['+44 20 7946 0000', '+442079460000']
	])('normalizes %s on US invitations', (input, e164) => {
		expect(normalizePhone(input, 'US')).toBe(e164);
	});

	it.each(['123-555-0123', '415-155-0123', '41+55550123', '0-415-555-0123', '('.repeat(30) + '4155550123'])(
		'rejects %s as a US local number',
		(input) => expect(normalizePhone(input, 'US')).toBeUndefined()
	);

	it('retains Indian local and explicit international forms', () => {
		expect(normalizePhone('(646) 555-0123', 'IN')).toBe('+916465550123');
		expect(normalizePhone('98765 43210', 'IN')).toBe('+919876543210');
		expect(normalizePhone('+44 20 7946 0000', 'IN')).toBe('+442079460000');
	});

	it.each(['+91 71855 50123', '0091 71855 50123', '91 71855 50123'])(
		'uses only the specified country for %s on an Indian invitation',
		(input) => expect(alternateLocalPhone(input, normalizePhone(input, 'IN')!)).toBeUndefined()
	);

	it('uses readable host formats for US and Indian numbers', () => {
		expect(displayPhone('+14155550123')).toBe('+1 (415) 555-0123');
		expect(displayPhone('+919876543210')).toBe('+91 98765 43210');
		expect(displayPhone('+442079460000')).toBe('+442079460000');
	});
});

describe('checking a reply', () => {
	it('accepts a full answer and tidies it', () => {
		const r = validateRsvp(content(), body({ name: '  Asha   Mary ', message: 'See you!' }));
		expect(r).toEqual({
			ok: true,
			input: { name: 'Asha Mary', phone: '+919876543210', events: { sangeet: 2, wedding: 3 }, meal: 'Vegetarian', message: 'See you!' }
		});
	});

	it('needs an answer for every function and nothing else', () => {
		expect(validateRsvp(content(), body({ events: { wedding: 1 } }))).toEqual({ ok: false, error: 'events' });
		expect(validateRsvp(content(), body({ events: { sangeet: 1, wedding: 1, haldi: 1 } }))).toEqual({ ok: false, error: 'events' });
	});

	it('keeps party sizes within the plus-one limit', () => {
		expect(validateRsvp(content({ maxPlusOnes: 2 }), body({ events: { sangeet: 3, wedding: 4 } }))).toEqual({ ok: false, error: 'events' });
		expect(validateRsvp(content({ allowPlusOnes: false }), body({ events: { sangeet: 2, wedding: 1 } }))).toEqual({ ok: false, error: 'events' });
		expect(validateRsvp(content({ allowPlusOnes: false }), body({ events: { sangeet: 1, wedding: 0 } })).ok).toBe(true);
	});

	it('only takes the host’s meal options, and drops the meal when nobody comes', () => {
		expect(validateRsvp(content(), body({ meal: 'Pizza' }))).toEqual({ ok: false, error: 'meal' });
		const r = validateRsvp(content(), body({ events: { sangeet: 0, wedding: 0 } }));
		expect(r.ok && r.input.meal).toBeNull();
	});

	it('never treats inherited object keys as answers', () => {
		const c = invitationContentSchema.parse({
			...content(),
			events: [{ id: 'constructor', kind: 'wedding', name: 'Wedding', date: '2027-02-13', start: '10:00' }]
		});
		expect(validateRsvp(c, body({ events: { unrelated: 0 } }))).toEqual({ ok: false, error: 'events' });
		expect(validateRsvp(c, body({ events: { constructor: 2 } })).ok).toBe(true);
		expect(partyAt({}, 'constructor')).toBe(0);
		expect(partyAt({ toString: 3 }, 'toString')).toBe(3);
		expect(summarize(c, [])).toMatchObject({ coming: 0, meals: [] });
	});

	it('names the problem field', () => {
		expect(validateRsvp(content(), body({ name: '   ' }))).toEqual({ ok: false, error: 'name' });
		expect(validateRsvp(content(), body({ phone: '123' }))).toEqual({ ok: false, error: 'phone' });
	});
});

describe('when replies are open', () => {
	it('closes at the end of the deadline day in the invitation’s time zone', () => {
		const c = content({ deadline: '2027-02-01' });
		// 23:59 on 1 Feb in India is 18:29 UTC.
		expect(rsvpOpen(c, new Date('2027-02-01T18:29:00Z'))).toBe(true);
		expect(rsvpOpen(c, new Date('2027-02-01T18:30:00Z'))).toBe(false);
		expect(rsvpOpen(content(), new Date('2030-01-01'))).toBe(true);
		// A zone whose clocks skip midnight after the deadline day still gets the whole day.
		const santiago = invitationContentSchema.parse({ ...content({ deadline: '2026-09-05' }), timezone: 'America/Santiago' });
		expect(rsvpOpen(santiago, new Date('2026-09-06T03:30:00Z'))).toBe(true); // 23:30 on 5 Sep there
		expect(rsvpOpen(santiago, new Date('2026-09-06T04:30:00Z'))).toBe(false);
		expect(rsvpOpen(content({ enabled: false }))).toBe(false);
	});
});

describe('summary and export', () => {
	const row = (over: Partial<RsvpRow>): RsvpRow => ({
		id: crypto.randomUUID(),
		invitationId: 'i',
		phone: '+919876543210',
		name: 'Guest',
		events: {},
		meal: null,
		message: null,
		editTokenHash: 'x',
		createdAt: new Date(0),
		updatedAt: new Date('2027-01-05T10:30:00Z'),
		...over
	});

	it('counts households and people per function and meals per household', () => {
		const s = summarize(content(), [
			row({ events: { sangeet: 2, wedding: 3 }, meal: 'Vegetarian' }),
			row({ events: { sangeet: 0, wedding: 1 }, meal: 'Jain' }),
			row({ events: { sangeet: 1, wedding: 2 } }),
			row({ events: { sangeet: 0, wedding: 0 } })
		]);
		expect(s).toMatchObject({ replies: 4, coming: 3, people: 6, declined: 1 });
		expect(s.events).toEqual([
			{ id: 'sangeet', name: 'Sangeet', households: 2, people: 3 },
			{ id: 'wedding', name: 'Wedding', households: 3, people: 6 }
		]);
		// Answers for a function the host has since removed don't count.
		const gone = summarize(content(), [row({ events: { haldi: 5, sangeet: 0, wedding: 0 } })]);
		expect(gone).toMatchObject({ coming: 0, people: 0, declined: 1, meals: [] });
		expect(s.meals).toEqual([
			{ meal: 'Vegetarian', people: 3 },
			{ meal: 'No preference', people: 2 },
			{ meal: 'Jain', people: 1 }
		]);
	});

	it('writes a spreadsheet-safe CSV', () => {
		const csv = rsvpCsv(content(), [row({ name: '=HYPERLINK("http://x")', events: { sangeet: 1, wedding: 2 }, message: 'Line one,\n"two"' })]);
		expect(csv.startsWith('\uFEFFName,Phone,Sangeet,Wedding,Meal,Message,Replied at (UTC)\r\n')).toBe(true);
		expect(csv).toContain(`"'=HYPERLINK(""http://x"")","=""+91 98765 43210""",1,2`);
		expect(csv).toContain('"Line one,\n""two"""');
		expect(csv).toContain('2027-01-05 10:30');
		// Every column but the phone is guarded, not just the first.
		const later = rsvpCsv(content(), [row({ name: 'Ok', meal: null, message: '=1+1', events: {} })]);
		expect(later).toContain(",'=1+1,");
	});

	it('exports a formatted US phone as text and escapes malformed stored values', () => {
		const c = { ...content(), region: 'US' as const };
		expect(rsvpCsv(c, [row({ phone: '+14155550123' })])).toContain(',"=""+1 (415) 555-0123""",');
		const csv = rsvpCsv(c, [row({ phone: '+1 (415) 555-0123"=2+2' })]);
		expect(csv).toContain(`,"'+1 (415) 555-0123""=2+2",`);
	});
});

describe('storing replies', () => {
	async function setup() {
		const d1 = await migratedD1();
		const db = getDb(d1);
		await d1
			.prepare("INSERT INTO authfn_users (id, primary_email, created_at, updated_at) VALUES ('u1', 'a@example.com', 0, 0), ('u2', 'b@example.com', 0, 0)")
			.bind()
			.run();
		const inv = await createInvitation(db, 'u1', { partner1: 'Meera', partner2: 'Karthik', date: '2027-02-13' });
		return { db, inv, d1 };
	}
	const input = (over = {}) => ({ name: 'Asha', phone: '+919876543210', events: { wedding: 2 }, meal: null, message: null, ...over });
	const ok = <T extends { ok: boolean }>(r: T) => {
		if (!r.ok) throw new Error(`expected ok, got ${JSON.stringify(r)}`);
		return r as Extract<T, { ok: true }>;
	};

	it('removes only the reply authorized by the current device cookie for that invitation', async () => {
		const { db, inv } = await setup();
		const other = await createInvitation(db, 'u2', { partner1: 'Ravi', partner2: 'Maya', date: '2027-02-14' });
		const first = ok(await saveRsvp(db, inv.id, input()));
		const unrelated = ok(await saveRsvp(db, other.id, input()));
		const current = ok(await saveRsvp(db, inv.id, input({ name: 'Asha R' }), first.row));
		for (const cookie of [undefined, first.cookie, unrelated.cookie, `${current.cookie}.invalid`]) {
			expect(await deleteOwnRsvp(db, inv.id, cookie, rsvpRevision(current.row))).toBe(false);
		}
		expect(await deleteOwnRsvp(db, inv.id, current.cookie, rsvpRevision(first.row))).toBe(false);
		expect(await deleteOwnRsvp(db, inv.id, current.cookie, rsvpRevision(current.row))).toBe(true);
		expect(await deleteOwnRsvp(db, inv.id, current.cookie, rsvpRevision(current.row))).toBe(false);
		expect(await ownRsvp(db, inv.id, current.cookie)).toBeUndefined();
		expect(await countRsvps(db, inv.id)).toBe(0);
		expect(await ownRsvp(db, other.id, unrelated.cookie)).toEqual(unrelated.row);
		expect(await saveRsvp(db, inv.id, input(), current.row)).toEqual({ ok: false, reason: 'changed' });
		expect(await countRsvps(db, inv.id)).toBe(0);
		const fresh = ok(await saveRsvp(db, inv.id, input()));
		expect(await deleteOwnRsvp(db, inv.id, fresh.cookie, rsvpRevision(current.row))).toBe(false);
	});

	it('lets only the device that replied change the reply', async () => {
		const { db, inv } = await setup();
		const first = ok(await saveRsvp(db, inv.id, input()));
		// Someone else with the same number, without that device's cookie, can't replace it.
		expect(await saveRsvp(db, inv.id, input({ name: 'Not Asha', events: { wedding: 0 } }))).toEqual({ ok: false, reason: 'taken' });
		expect((await listRsvps(db, inv.id, 'u1'))[0]).toMatchObject({ name: 'Asha', events: { wedding: 2 } });

		const own = await ownRsvp(db, inv.id, first.cookie);
		const second = ok(await saveRsvp(db, inv.id, input({ name: 'Asha R', events: { wedding: 4 } }), own));
		expect(second.row.id).toBe(first.row.id);
		expect(await countRsvps(db, inv.id)).toBe(1);
		expect((await listRsvps(db, inv.id, 'u1'))[0]).toMatchObject({ name: 'Asha R', events: { wedding: 4 } });
		// The new token replaces the old one.
		expect(await ownRsvp(db, inv.id, first.cookie)).toBeUndefined();
		expect(await ownRsvp(db, inv.id, second.cookie)).toBeDefined();
	});

	it('moves a reply to a new number, but not onto another household’s number', async () => {
		const { db, inv } = await setup();
		const a = ok(await saveRsvp(db, inv.id, input()));
		ok(await saveRsvp(db, inv.id, input({ phone: '+919999999999', name: 'Ravi' })));
		const own = await ownRsvp(db, inv.id, a.cookie);
		expect(await saveRsvp(db, inv.id, input({ phone: '+919999999999' }), own)).toEqual({ ok: false, reason: 'taken' });
		const moved = ok(await saveRsvp(db, inv.id, input({ phone: '+918888888888' }), own));
		expect(moved.row).toMatchObject({ id: a.row.id, phone: '+918888888888' });
		expect(await countRsvps(db, inv.id)).toBe(2);
	});

	it('keeps the alternate-number result if the host deletes the reply after the save attempt', async () => {
		const { db, inv, d1 } = await setup();
		const alternate = ok(await saveRsvp(db, inv.id, input({ name: 'Riley', phone: '+917185550123' })));
		const batch = d1.batch.bind(d1);
		d1.batch = async <T>(statements: D1PreparedStatement[]) => {
			d1.batch = batch;
			const result = await batch<T>(statements);
			await deleteRsvp(db, inv.id, alternate.row.id, 'u1');
			return result;
		};

		const local = input({ name: 'Riley', phone: '+17185550123' });
		const reply = () => saveRsvp(db, inv.id, local, undefined, undefined, undefined, alternate.row.phone);
		expect(await reply()).toEqual({ ok: false, reason: 'phone_country' });
		expect(await countRsvps(db, inv.id)).toBe(0);
		expect((await reply()).ok).toBe(true);
	});

	it('reports a full invitation when an alternate number also matches', async () => {
		const { db, inv } = await setup();
		const alternate = ok(await saveRsvp(db, inv.id, input({ name: 'Riley', phone: '+917185550123' })));
		const local = input({ name: 'Riley', phone: '+17185550123' });
		expect(await saveRsvp(db, inv.id, local, undefined, undefined, 1, alternate.row.phone))
			.toEqual({ ok: false, reason: 'full' });
		expect(await saveRsvp(db, inv.id, input({ phone: alternate.row.phone }), undefined, undefined, 1))
			.toEqual({ ok: false, reason: 'taken' });
	});

	it('rejects bad cookies', async () => {
		const { db, inv } = await setup();
		const { cookie } = ok(await saveRsvp(db, inv.id, input()));
		const [id] = cookie.split('.');
		for (const bad of [undefined, '', id, `${id}.wrong`, `${id}.${'a'.repeat(200)}`]) {
			expect(await ownRsvp(db, inv.id, bad)).toBeUndefined();
		}
		expect(await ownRsvp(db, 'other-invitation', cookie)).toBeUndefined();
	});

	it('stops new households at the cap, even when they arrive together, but keeps updates working', async () => {
		const { db, inv } = await setup();
		const first = ok(await saveRsvp(db, inv.id, input(), undefined, new Date(), 3));
		const results = await Promise.all(
			[1, 2, 3, 4].map((i) => saveRsvp(db, inv.id, input({ phone: `+91900000000${i}` }), undefined, new Date(), 3))
		);
		expect(results.filter((r) => r.ok)).toHaveLength(2);
		expect(results.filter((r) => !r.ok && r.reason === 'full')).toHaveLength(2);
		expect(await countRsvps(db, inv.id)).toBe(3);
		const own = await ownRsvp(db, inv.id, first.cookie);
		expect((await saveRsvp(db, inv.id, input({ events: { wedding: 1 } }), own, new Date(), 3)).ok).toBe(true);
	});

	it('shows and deletes replies only for the owner, and deletes them with the invitation', async () => {
		const { db, inv } = await setup();
		const { row } = ok(await saveRsvp(db, inv.id, input()));
		expect(await listRsvps(db, inv.id, 'u2')).toEqual([]);
		expect(await listRsvpAnswersForOwner(db, 'u2')).toEqual([]);
		const other = await createInvitation(db, 'u2', { partner1: 'Anjali', partner2: 'Priya', date: '2027-03-01' });
		ok(await saveRsvp(db, other.id, input({ events: { wedding: 5 } })));
		expect(await listRsvpAnswersForOwner(db, 'u1')).toEqual([{ invitationId: inv.id, events: { wedding: 2 }, meal: null }]);
		expect(await deleteRsvp(db, inv.id, row.id, 'u2')).toBe(false);
		expect(await deleteRsvp(db, inv.id, row.id, 'u1')).toBe(true);
		expect(await countRsvps(db, inv.id)).toBe(0);
		// Once removed, the guest can answer again from any device.
		ok(await saveRsvp(db, inv.id, input()));
		expect(await deleteInvitation(db, inv.id, 'u1')).toBe(true);
		expect(await countRsvps(db, inv.id)).toBe(0);
	});
});
