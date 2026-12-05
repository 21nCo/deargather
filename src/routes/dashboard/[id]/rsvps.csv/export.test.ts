import { beforeEach, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { getDb } from '#lib/server/db/client.ts';
import { invitations, rsvps } from '#lib/server/db/app-schema.ts';
import { users } from '#lib/server/db/generated/authfn-schema.ts';
import { createInvitation, publishInvitation } from '#lib/server/invitations.ts';
import { migratedD1 } from '#lib/server/test-d1.ts';
import { GET } from './+server.ts';
import { GET as GET_ACCOUNT } from '../../account.json/+server.ts';

const worker = vi.hoisted(() => {
	const platform = { env: { MEDIA: { get: vi.fn(), list: vi.fn() } } };
	(globalThis as Record<string, unknown>).__sveltekit_cloudflare_platform = platform;
	return platform;
});
const bucket = worker.env.MEDIA;

const alice = 'test-host-alice';
const bob = 'test-host-bob';
const date = new Date('2027-02-13T10:00:00Z');
const origin = 'https://example.test';
let db: ReturnType<typeof getDb>;
let ownedId: string;
let secondId: string;
let otherId: string;

beforeEach(async () => {
	vi.resetAllMocks();
	db = getDb(await migratedD1());
	await db.insert(users).values([alice, bob].map((id) => ({
		id, primaryEmail: `${id}@example.test`, createdAt: date, updatedAt: date,
		metadata: { internal: 'test-internal-account-data' }
	}))).run();
	const create = (actorId: string, partner1: string) =>
		createInvitation(db, actorId, { partner1, partner2: '', date: '2027-02-13' });
	ownedId = (await create(alice, 'Avery')).id;
	secondId = (await create(alice, 'Sam')).id;
	otherId = (await create(bob, 'Jordan')).id;
	await publishInvitation(db, ownedId, alice);
	await db.insert(rsvps).values([
		{ id: 'test-owned-reply', invitationId: ownedId, name: 'Morgan' },
		{ id: 'test-other-reply', invitationId: otherId, name: 'Taylor' }
	].map((reply) => ({
		...reply, phone: '+12025550123', events: { wedding: 2, 'old-event': 1 },
		editTokenHash: 'test-edit-token-hash', createdAt: date, updatedAt: date
	}))).run();
});

function hostRequest(path: string, actorId = alice, type: string | null = 'session') {
	return {
		url: new URL(path, origin),
		locals: { db, getSession: async () => type ? { type, actorId, subject: { email: 'session@example.test' } } : null }
	};
}

function download(id: string, query = '', type: string | null = 'session') {
	return GET({
		...hostRequest(`/dashboard/${id}/rsvps.csv${query}`, alice, type),
		params: { id }
	} as Parameters<typeof GET>[0]);
}

function downloadAccount(actorId = alice, type: string | null = 'session') {
	return GET_ACCOUNT(hostRequest(`/dashboard/account.json?owner=${bob}`, actorId, type) as Parameters<typeof GET_ACCOUNT>[0]);
}

const mediaKey = (id: string, digit: string) => `inv/${id}/${digit.repeat(32)}.png`;
const mediaQuery = (key: string) => `?${new URLSearchParams({ export: 'media', key })}`;

it('exports the signed-in account fields and links only to its invitations', async () => {
	const response = await downloadAccount();
	expect(response.headers.get('cache-control')).toBe('private, no-store');
	expect(response.headers.get('content-disposition')).toBe('attachment; filename="deargather-account.json"');
	const body = await response.json() as { account: unknown; invitations: unknown[] };
	expect(body.account).toEqual({
		id: alice, email: `${alice}@example.test`, emailVerifiedAt: null,
		createdAt: date.toISOString(), updatedAt: date.toISOString()
	});
	expect(body.invitations).toHaveLength(2);
	expect(body.invitations).toEqual(expect.arrayContaining([
		{ id: ownedId, title: 'Avery', data: `${origin}/dashboard/${ownedId}/rsvps.csv?export=invitation` },
		{ id: secondId, title: 'Sam', data: `${origin}/dashboard/${secondId}/rsvps.csv?export=invitation` }
	]));
	expect(bucket.list).not.toHaveBeenCalled();
});

it('exports the account record for a host with no invitations', async () => {
	const id = 'test-host-with-no-invitations';
	await db.insert(users).values({ id, primaryEmail: 'empty@example.test', createdAt: date, updatedAt: date }).run();
	const response = await downloadAccount(id);
	expect(await response.json()).toMatchObject({ account: { id }, invitations: [] });
});

it('preserves published and draft data, exports the full safe RSVP record and leaves the CSV interface intact', async () => {
	const draft = await db.select().from(invitations).where(eq(invitations.id, ownedId)).get();
	if (!draft) throw new Error('Missing test invitation');
	await db.update(invitations).set({
		content: { ...draft.content, welcome: 'A new welcome from Avery' },
		design: { ...draft.design, template: 'minimal' }
	}).where(eq(invitations.id, ownedId)).run();
	const response = await download(ownedId, '?export=invitation');
	const body = await response.json() as { invitation: unknown; rsvps: unknown; media: string; rsvpCsv: string };
	expect(body.invitation).toEqual({
		id: ownedId,
		slug: draft.slug,
		title: draft.title,
		content: { ...draft.content, welcome: 'A new welcome from Avery' },
		design: { ...draft.design, template: 'minimal' },
		publishedContent: draft.content,
		publishedDesign: draft.design,
		publishedAt: draft.publishedAt?.toISOString() ?? null,
		createdAt: draft.createdAt.toISOString(),
		updatedAt: draft.updatedAt.toISOString()
	});
	expect(body.rsvps).toEqual([{
		id: 'test-owned-reply', name: 'Morgan', phone: '+12025550123', events: { wedding: 2, 'old-event': 1 },
		meal: null, message: null, createdAt: date.toISOString(), updatedAt: date.toISOString()
	}]);
	expect(body.media).toBe(`${origin}/dashboard/${ownedId}/rsvps.csv?export=media-index`);
	expect(body.rsvpCsv).toBe(`${origin}/dashboard/${ownedId}/rsvps.csv`);
	const csv = await download(ownedId);
	expect(csv.headers.get('content-type')).toBe('text/csv; charset=utf-8');
	const text = await csv.text();
	expect(text).toContain('Morgan');
	expect(text).not.toContain('Taylor');
	expect(text).not.toContain('test-edit-token-hash');
});

it('requires a host session and an owned invitation before accessing export data', async () => {
	await expect(downloadAccount(alice, null)).rejects.toMatchObject({ status: 303 });
	await expect(downloadAccount(alice, 'api-key')).rejects.toMatchObject({ status: 303 });
	for (const query of ['', '?export=invitation', '?export=media-index']) {
		await expect(download(ownedId, query, null)).rejects.toMatchObject({ status: 303 });
		await expect(download(ownedId, query, 'api-key')).rejects.toMatchObject({ status: 303 });
		await expect(download(otherId, query)).rejects.toMatchObject({ status: 404 });
	}
	const ownedMedia = mediaQuery(mediaKey(ownedId, 'a'));
	await expect(download(ownedId, ownedMedia, null)).rejects.toMatchObject({ status: 303 });
	await expect(download(ownedId, ownedMedia, 'api-key')).rejects.toMatchObject({ status: 303 });
	await expect(download(otherId, mediaQuery(mediaKey(otherId, 'a')))).rejects.toMatchObject({ status: 404 });
	await expect(download(ownedId, mediaQuery(mediaKey(otherId, 'a')))).rejects.toMatchObject({ status: 404 });
	expect(bucket.list).not.toHaveBeenCalled();
	expect(bucket.get).not.toHaveBeenCalled();
});

it('pages media within the owned prefix and downloads the original bytes as a private attachment', async () => {
	const key = mediaKey(ownedId, 'a');
	const wrongOwner = { key: mediaKey(ownedId, 'b'), size: 3, customMetadata: { owner: bob } };
	bucket.list.mockResolvedValueOnce({
		objects: [{ key, size: 3 }, { key: mediaKey(otherId, 'a'), size: 3 }, wrongOwner],
		truncated: true
	}).mockResolvedValueOnce({ objects: [], truncated: false });
	const response = await download(ownedId, '?export=media-index');
	expect(bucket.list).toHaveBeenNthCalledWith(1, {
		prefix: `inv/${ownedId}/`, startAfter: undefined, include: ['customMetadata']
	});
	const page = await response.json() as { files: unknown; next: string };
	expect(page.files).toEqual([{
		path: `/media/${key}`, bytes: 3,
		download: `${origin}/dashboard/${ownedId}/rsvps.csv${mediaQuery(key)}`
	}]);
	const next = new URL(page.next);
	expect(next.origin).toBe(origin);
	const following = await download(ownedId, next.search);
	expect(await following.json()).toEqual({ version: 1, files: [], next: null });
	expect(bucket.list).toHaveBeenLastCalledWith({
		prefix: `inv/${ownedId}/`, startAfter: wrongOwner.key, include: ['customMetadata']
	});

	const bytes = new Uint8Array([1, 2, 3]);
	bucket.get.mockResolvedValueOnce({ key, size: 3, body: new Response(bytes).body });
	const attachment = await download(ownedId, mediaQuery(key));
	expect(await attachment.arrayBuffer()).toEqual(bytes.buffer);
	expect(attachment.headers.get('content-disposition')).toMatch(/^attachment;/);
	expect(attachment.headers.get('cache-control')).toBe('private, no-store');
	expect(attachment.headers.get('content-type')).toBe('image/png');
	expect(bucket.get).toHaveBeenCalledWith(key);

	const cancel = vi.fn();
	const body = new ReadableStream({ cancel });
	bucket.get.mockResolvedValueOnce({ ...wrongOwner, body });
	await expect(download(ownedId, mediaQuery(wrongOwner.key))).rejects.toMatchObject({ status: 404 });
	expect(cancel).toHaveBeenCalledOnce();
	bucket.get.mockResolvedValueOnce(null);
	await expect(download(ownedId, mediaQuery(key))).rejects.toMatchObject({ status: 404 });
});

it.each([
	() => 'invalid',
	() => mediaKey(otherId, 'a'),
	() => `inv/${ownedId}/${'é'.repeat(512)}`
])('rejects a continuation key outside the owned prefix or storage limits', async (key) => {
	const query = new URLSearchParams({ export: 'media-index', after: key() });
	await expect(download(ownedId, `?${query}`)).rejects.toMatchObject({ status: 400 });
	expect(bucket.list).not.toHaveBeenCalled();
});
