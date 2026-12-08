import { afterAll, expect, it, vi } from 'vitest';
import type { Cookies } from '@sveltejs/kit';
import type { Region } from '#lib/invitation/schema.ts';
import { getDb } from '#lib/server/db/client.ts';
import { createInvitation, getOwnedInvitation, publishInvitation, saveDraft } from '#lib/server/invitations.ts';
import { listRsvps } from '#lib/server/rsvps.ts';
import { migratedD1 } from '#lib/server/test-d1.ts';
import { load as overview } from '../../dashboard/[id]/+page.server.ts';
import { POST } from './+server.ts';
import { actions as manage } from './manage/+page.server.ts';

const { env } = vi.hoisted(() => {
	// The adapter resolves cloudflare:workers to its Node proxy during Vitest runs.
	const env = { DB: undefined as D1Database | undefined };
	vi.stubGlobal('__sveltekit_cloudflare_platform', { env });
	return { env };
});
vi.mock('#lib/server/turnstile.ts', () => ({
	turnstileSecret: () => 'test-turnstile-secret',
	verifyTurnstile: async () => true
}));

afterAll(() => vi.unstubAllGlobals());

it('uses the published region and updates the same US household', async () => {
	const d1 = await migratedD1();
	env.DB = d1;
	await d1.prepare(
		"INSERT INTO authfn_users (id, primary_email, created_at, updated_at) VALUES ('test-host', 'host@example.test', 0, 0)"
	).run();
	const db = getDb(d1);
	const hostId = 'test-host';
	const draft = await createInvitation(db, hostId, {
		partner1: 'Avery', partner2: '', date: '2027-02-13', region: 'US'
	});
	expect(await publishInvitation(db, draft.id, hostId)).toBe(true);
	const loadOverview = () => overview({
		locals: {
			db,
			getSession: async () => ({ type: 'session', actorId: hostId, subject: { email: 'host@example.test' } })
		},
		params: { id: draft.id },
		url: new URL(`https://example.test/dashboard/${draft.id}`)
	} as Parameters<typeof overview>[0]);
	await expect(loadOverview()).resolves.toMatchObject({ replyRegionNotice: false });
	expect((await saveDraft(db, draft.id, hostId, {
		title: draft.title,
		design: draft.design,
		content: { ...draft.content, region: 'IN' },
		saveId: 'test-change-draft-region'
	}, draft.updatedAt)).ok).toBe(true);
	// The host sees the notice even if a first reply comes in after the page loads.
	await expect(loadOverview()).resolves.toMatchObject({ replyRegionNotice: true });

	const cookieValues = new Map<string, string>();
	const cookies = {
		get: (name: string) => cookieValues.get(name),
		set: (name: string, value: string) => { cookieValues.set(name, value); }
	} as Cookies;
	let revision: string | null = null;
	const reply = async (phone: string, count: number, region: Region | null = 'US', legacy = false) => {
		const result = await POST({
			locals: { db },
			params: { slug: draft.slug },
			cookies,
			request: new Request(`https://example.test/${draft.slug}/rsvp`, {
				method: 'POST',
				body: JSON.stringify({
					name: 'Riley', phone, region: region ?? undefined, events: { wedding: count },
					revision: legacy ? undefined : revision, turnstileToken: 'test-turnstile-token'
				})
			})
		} as Parameters<typeof POST>[0]);
		if (result.ok) revision = (await result.clone().json() as { own: { revision: string } }).own.revision;
		return result;
	};

	// An older form without a region understands the existing phone error.
	const older = await reply('(646) 555-0123', 1, null);
	expect(older.status).toBe(400);
	await expect(older.json()).resolves.toMatchObject({ error: 'phone' });

	const first = await reply('(646) 555-0123', 1);
	expect(first.status).toBe(200);
	await expect(first.json()).resolves.toMatchObject({ own: { phone: '+16465550123' } });
	const initial = await listRsvps(db, draft.id, hostId);
	expect(initial).toHaveLength(1);
	await expect(loadOverview()).resolves.toMatchObject({ replyRegionNotice: true });

	const updated = await reply('1-646-555-0123', 2);
	expect(updated.status).toBe(200);
	const replies = await listRsvps(db, draft.id, hostId);
	expect(replies).toHaveLength(1);
	expect(replies[0]).toMatchObject({ id: initial[0].id, phone: '+16465550123', events: { wedding: 2 } });

	expect(await publishInvitation(db, draft.id, hostId)).toBe(true);
	const stale = await reply('(718) 555-0123', 1);
	expect(stale.status).toBe(400);
	await expect(stale.json()).resolves.toMatchObject({ error: 'phone_region' });
	expect((await reply('+1 (646) 555-0123', 2)).status).toBe(200);

	// The previous region may have saved a guest's local number as +91.
	cookieValues.clear();
	revision = null;
	const ambiguousIn = await reply('(646) 555-0123', 2, 'IN');
	expect(ambiguousIn.status).toBe(409);
	await expect(ambiguousIn.json()).resolves.toMatchObject({ error: 'phone_country' });
	const ambiguousOlder = await reply('(646) 555-0123', 2, null);
	expect(ambiguousOlder.status).toBe(409);
	await expect(ambiguousOlder.json()).resolves.toMatchObject({ error: 'taken' });

	const indian = await reply('(718) 555-0123', 1, 'IN');
	expect(indian.status).toBe(200);
	await expect(indian.json()).resolves.toMatchObject({ own: { phone: '+917185550123' } });
	const previousDevice = Array.from(cookieValues.entries());
	const previousRevision = revision;
	const latest = (await getOwnedInvitation(db, draft.id, hostId))!;
	expect((await saveDraft(db, draft.id, hostId, {
		title: draft.title,
		design: draft.design,
		content: draft.content,
		saveId: 'test-restore-draft-region'
	}, latest.updatedAt)).ok).toBe(true);
	expect(await publishInvitation(db, draft.id, hostId)).toBe(true);
	cookieValues.clear();
	revision = null;
	for (const phone of ['(718) 555-0123', '1-718-555-0123']) {
		const ambiguous = await reply(phone, 2);
		expect(ambiguous.status).toBe(409);
		await expect(ambiguous.json()).resolves.toMatchObject({ error: 'phone_country' });
	}
	expect(await listRsvps(db, draft.id, hostId)).toHaveLength(2);

	for (const [key, value] of previousDevice) cookieValues.set(key, value);
	revision = previousRevision;
	const corrected = await reply('(718) 555-0123', 2);
	expect(corrected.status).toBe(200);
	await expect(corrected.json()).resolves.toMatchObject({ own: { phone: '+17185550123' } });
	expect(await listRsvps(db, draft.id, hostId)).toHaveLength(2);

	// A different caller can give their country code, even with identical local digits.
	cookieValues.clear();
	revision = null;
	expect((await reply('+91 71855 50123', 1)).status).toBe(200);
	expect(await listRsvps(db, draft.id, hostId)).toHaveLength(3);

	const remove = manage.default!;
	await expect(remove({
		locals: { db }, params: { slug: draft.slug }, cookies,
		request: new Request(`https://example.test/${draft.slug}/rsvp/manage`, {
			method: 'POST', body: new URLSearchParams({ confirm: 'remove', revision: revision! })
		})
	} as Parameters<typeof remove>[0])).resolves.toEqual({ removed: true });
	for (const legacy of [false, true]) {
		const attemptedUpdate = await reply('+91 71855 50123', 1, 'US', legacy);
		expect(attemptedUpdate.status).toBe(409);
		await expect(attemptedUpdate.json()).resolves.toMatchObject({ error: 'changed' });
	}
	expect(await listRsvps(db, draft.id, hostId)).toHaveLength(2);
});
