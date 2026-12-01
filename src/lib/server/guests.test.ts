import { describe, expect, it, vi } from 'vitest';
import { actions, load } from '../../routes/dashboard/[id]/guests/+page.server.ts';
import { createAgentToken } from './agent-tokens.ts';
import { getDb, type Db } from './db/client.ts';
import { addGuests, editGuest, listGuests, MAX_GUESTS, parseGuestPaste, removeGuest, validateGuest } from './guests.ts';
import { createInvitation, deleteInvitation, publishInvitation, saveDraft } from './invitations.ts';
import { saveRsvp } from './rsvps.ts';
import { migratedD1 } from './test-d1.ts';

vi.hoisted(() => {
	(globalThis as Record<string, unknown>).__sveltekit_cloudflare_platform = { env: {} };
});
const { handle } = await import('../../hooks.server.ts');

const GUEST = { name: 'Orin Vale', email: 'orin@example.com', phone: '+14155550123', partySize: 3, group: 'Moonfern crew' };
const MINIMAL = { name: 'Nyla Reed', email: null, phone: null, partySize: 1, group: null };
const FIELDS = { name: GUEST.name, email: GUEST.email, phone: '(415) 555-0123', partySize: '3', group: GUEST.group };

async function setup() {
	const d1 = await migratedD1();
	const db = getDb(d1);
	await d1.prepare(
		"INSERT INTO authfn_users (id, primary_email, created_at, updated_at) VALUES ('test-host', 'host@example.com', 0, 0), ('test-other', 'other@example.com', 0, 0)"
	).run();
	const invitation = await createInvitation(db, 'test-host', { partner1: 'Liora', partner2: 'Tavin', date: '2027-06-18', region: 'US' });
	const other = await createInvitation(db, 'test-other', { partner1: 'Mira', partner2: 'Oren', date: '2027-08-02', region: 'US' });
	return { d1, db, invitation, other };
}

function event(db: Db, id: string, { owner = 'test-host', search = '', fields }: {
	owner?: string;
	search?: string;
	fields?: Record<string, string>;
} = {}) {
	const url = new URL(`https://deargather.test/dashboard/${id}/guests${search}`);
	return {
		url,
		params: { id },
		route: { id: '/dashboard/[id]/guests' },
		request: new Request(url, fields ? { method: 'POST', body: new URLSearchParams(fields) } : undefined),
		locals: { db, getSession: async () => ({ type: 'session', actorId: owner, subject: { email: 'host@example.com' } }) },
		setHeaders: vi.fn()
	};
}

function reply(db: Db, invitationId: string, phone: string) {
	return saveRsvp(db, invitationId, { phone, name: 'Iona Fable', events: { wedding: 0 }, meal: null, message: null });
}

describe('guest fields and paste format', () => {
	it('validates and normalizes a manual entry with the invitation region', () => {
		expect(validateGuest(FIELDS, 'US')).toEqual({ guest: GUEST });
		expect(validateGuest({ ...FIELDS, phone: '98765 43210' }, 'IN')).toMatchObject({ guest: { phone: '+919876543210' } });
		for (const invalid of [
			{ name: ' ' }, { name: 'A\u0000B' }, { email: 'unroutable' }, { phone: 'wrong' },
			{ partySize: '0' }, { partySize: '22' }, { partySize: '1.5' }, { group: 'x'.repeat(81) }
		]) expect(validateGuest({ ...FIELDS, ...invalid } as typeof FIELDS, 'US')).toHaveProperty('error');
	});

	it('accepts one to three CSV or TSV fields, blanks, and quoted names', () => {
		const parsed = parseGuestPaste([
			'Nyla Reed', 'Iona Fable,iona@example.com', 'Orin Vale,,(415) 555-0123',
			'  "Fable, Rui",rui@example.com,202-555-0142', 'Arlo Moss\tarlo@example.com',
			'"Vale, Wren"\t\t415-555-0199', '"Terin ""Tin"" Reed",,', '',
			'Mira Fenn\tmira@example.com\t646-555-0137'
		].join('\r\n'), 'US');
		expect(parsed.entries.map(({ name, email, phone }) => [name, email, phone])).toEqual([
			['Nyla Reed', null, null], ['Iona Fable', 'iona@example.com', null], ['Orin Vale', null, '+14155550123'],
			['Fable, Rui', 'rui@example.com', '+12025550142'], ['Arlo Moss', 'arlo@example.com', null],
			['Vale, Wren', null, '+14155550199'], ['Terin "Tin" Reed', null, null], ['Mira Fenn', 'mira@example.com', '+16465550137']
		]);
		expect(parsed.entries.every((entry) => entry.partySize === 1 && entry.group === null)).toBe(true);
		expect(parsed.issues).toEqual([]);
	});

	it('reports original line numbers and keeps skipped text available for correction', () => {
		const bad = [
			',orphan@example.com', '\torphan@example.com', 'Orin,not-an-email', '"Stray quote,orin@example.com',
			'Orin,orin@example.com\t415-555-0123', 'Orin\torin@example.com,415-555-0123', 'Orin,orin@example.com,wrong',
			'Orin,orin@example.com,,extra', '"Nyla" trailing'
		];
		const parsed = parseGuestPaste(['Nyla Reed', '', ...bad].join('\n'), 'US');
		expect(parsed.entries).toEqual([MINIMAL]);
		expect(parsed.issues.map(({ line }) => line)).toEqual(bad.map((_, i) => i + 3));
		expect(parsed.rejected).toBe(bad.length);
		expect(parsed.retryPaste).toBe(bad.join('\n'));
	});
});

describe('guest list storage', () => {
	it('imports up to 3,000 entries atomically and lets only one competing final entry fit', async () => {
		const { db, invitation, other } = await setup();
		const bulk = Array.from({ length: MAX_GUESTS - 1 }, (_, i) => ({ ...MINIMAL, name: `Guest ${i + 1}` }));
		expect(await addGuests(db, invitation.id, 'test-host', bulk)).toBe(MAX_GUESTS - 1);
		expect(await addGuests(db, invitation.id, 'test-host', [MINIMAL, GUEST])).toBe(0);
		const counts = await Promise.all([
			addGuests(db, invitation.id, 'test-host', [MINIMAL]),
			addGuests(db, invitation.id, 'test-host', [GUEST])
		]);
		expect(counts.sort()).toEqual([0, 1]);
		expect(await listGuests(db, invitation.id, 'test-host')).toHaveLength(MAX_GUESTS);
		expect(await addGuests(db, other.id, 'test-other', [GUEST])).toBe(1);
	});

	it('scopes every mutation to the owner and invitation and cascades on invitation removal', async () => {
		const { d1, db, invitation, other } = await setup();
		expect(await addGuests(db, invitation.id, 'test-other', [GUEST])).toBe(0);
		expect(await addGuests(db, invitation.id, 'test-host', [MINIMAL, GUEST])).toBe(2);
		const [{ guest: nyla }, { guest: orin }] = await listGuests(db, invitation.id, 'test-host');
		expect(await listGuests(db, invitation.id, 'test-other')).toEqual([]);
		expect(await editGuest(db, invitation.id, 'test-other', orin.id, MINIMAL)).toBe(false);
		expect(await removeGuest(db, other.id, 'test-other', orin.id)).toBe(false);
		expect(await editGuest(db, invitation.id, 'test-host', orin.id, { ...GUEST, partySize: 4 })).toBe(true);
		expect((await listGuests(db, invitation.id, 'test-host'))[1].guest).toMatchObject({ ...GUEST, partySize: 4 });
		expect(await removeGuest(db, invitation.id, 'test-host', nyla.id)).toBe(true);
		await addGuests(db, other.id, 'test-other', [MINIMAL]);
		expect(await deleteInvitation(db, invitation.id, 'test-host')).toBe(true);
		expect(await d1.prepare('SELECT invitation_id FROM guests').all()).toMatchObject({
			results: [{ invitation_id: other.id }]
		});
	});
});

describe('guest list page', () => {
	it('filters by exact canonical phone within this invitation, including replies that decline', async () => {
		const { db, invitation, other } = await setup();
		const local = event(db, invitation.id, { fields: FIELDS });
		expect(await actions.add(local as never)).toMatchObject({ message: 'Guest added.' });
		await addGuests(db, invitation.id, 'test-host', [MINIMAL, { ...MINIMAL, name: 'Sora Ash', phone: '+14155550199' }]);
		expect((await reply(db, other.id, '+14155550199')).ok).toBe(true);
		expect((await reply(db, invitation.id, '+14155550123')).ok).toBe(true);

		const get = event(db, invitation.id, { search: '?filter=replied' });
		expect(await load(get as never)).toMatchObject({
			status: 'replied',
			counts: { all: 3, replied: 1, 'not-replied': 2 },
			entries: [{ name: GUEST.name, phone: '+1 (415) 555-0123', replied: true }]
		});
		expect(get.setHeaders).toHaveBeenCalledWith({ 'cache-control': 'private, no-store' });
		expect(await load(event(db, invitation.id, { search: '?filter=not-replied' }) as never)).toMatchObject({
			status: 'not-replied',
			entries: [{ name: MINIMAL.name, replied: false }, { name: 'Sora Ash', replied: false }]
		});
	});

	it('protects ambiguous phone numbers submitted after a published region changes', async () => {
		const { db, invitation } = await setup();
		const owner = 'test-host';
		const phone = '+17185550123';
		expect(await publishInvitation(db, invitation.id, owner)).toBe(true);
		await addGuests(db, invitation.id, owner, [{ ...GUEST, phone }]);
		expect((await reply(db, invitation.id, phone)).ok).toBe(true);
		const [{ guest }] = await listGuests(db, invitation.id, owner);

		const draft = await saveDraft(db, invitation.id, owner, {
			title: invitation.title,
			design: invitation.design,
			content: { ...invitation.content, region: 'IN' },
			saveId: 'test-region-change'
		}, invitation.updatedAt);
		expect(draft.ok).toBe(true);
		expect(await load(event(db, invitation.id) as never)).toMatchObject({ invitation: { region: 'US' } });
		expect(await publishInvitation(db, invitation.id, owner)).toBe(true);

		const fields = { ...FIELDS, phone: '718-555-0123', region: 'US' };
		const error = 'The invitation’s region changed. Enter the phone with its country code.';
		expect(await actions.add(event(db, invitation.id, { fields }) as never)).toMatchObject({
			status: 400, data: { inputRegion: 'US', error, values: { phone: fields.phone } }
		});
		expect(await actions.edit(event(db, invitation.id, { fields: { ...fields, id: guest.id } }) as never)).toMatchObject({
			status: 400, data: { inputRegion: 'US', error, values: { phone: fields.phone } }
		});
		const ambiguous = 'Iona Fable,,718-555-0123';
		const explicit = 'Nyla Reed,,+1 (646) 555-0137';
		expect(await actions.import(event(db, invitation.id, { fields: { paste: ambiguous + '\n' + explicit, region: 'US' } }) as never))
			.toMatchObject({ message: 'Added 1 guest.', inputRegion: 'US', paste: ambiguous, issues: [{ line: 1, reason: error }] });
		expect(await actions.edit(event(db, invitation.id, { fields: { ...fields, id: guest.id, phone } }) as never))
			.toMatchObject({ message: 'Guest updated.' });
		expect(await listGuests(db, invitation.id, owner)).toMatchObject([
			{ guest: { name: 'Nyla Reed', phone: '+16465550137' }, replied: false },
			{ guest: { name: 'Orin Vale', phone }, replied: true }
		]);
	});

	it('returns not found to a different host for the page and every action', async () => {
		const { db, invitation } = await setup();
		const forbidden = event(db, invitation.id, { owner: 'test-other', fields: FIELDS });
		await expect(load(forbidden as never)).rejects.toMatchObject({ status: 404 });
		for (const action of Object.values(actions)) {
			await expect(action(forbidden as never)).rejects.toMatchObject({ status: 404 });
		}
	});

	it('returns not found to an agent token before executing a read or a write', async () => {
		const { db, invitation } = await setup();
		const agent = await createAgentToken(db, 'test-host', 'Test agent');
		if (!agent.ok) throw new Error('Could not create the local test agent');
		for (const method of ['GET', 'POST']) {
			const attempt = event(db, invitation.id, { search: method === 'POST' ? '?/add' : '' });
			attempt.request = new Request(attempt.url, {
				method,
				headers: { authorization: `Bearer ${agent.token}` },
				body: method === 'POST' ? new URLSearchParams(FIELDS) : undefined
			});
			const resolve = vi.fn();
			const response = await handle({ event: attempt as never, resolve });
			expect(response.status).toBe(404);
			expect(resolve).not.toHaveBeenCalled();
		}
		expect(await listGuests(db, invitation.id, 'test-host')).toEqual([]);
	});

	it('distinguishes a batch too large to import from an invitation at capacity', async () => {
		const { db, invitation } = await setup();
		const paste = Array.from({ length: MAX_GUESTS + 1 }, (_, index) => `Fable Guest ${index + 1}`).join('\n');
		const attempt = event(db, invitation.id, { fields: { paste } });
		expect(await actions.import(attempt as never)).toMatchObject({
			status: 400, data: { error: 'Paste up to 3,000 guests at a time.', paste }
		});
		expect(await listGuests(db, invitation.id, 'test-host')).toEqual([]);
	});

	it('imports valid rows and keeps only skipped rows in the retry field', async () => {
		const { db, invitation } = await setup();
		const attempt = event(db, invitation.id, { fields: { paste: 'Nyla Reed\nOrin,invalid' } });
		expect(await actions.import(attempt as never)).toMatchObject({
			message: 'Added 1 guest.', rejected: 1, paste: 'Orin,invalid', issues: [{ line: 2 }]
		});
		expect(await listGuests(db, invitation.id, 'test-host')).toMatchObject([{ guest: MINIMAL }]);
	});
});
