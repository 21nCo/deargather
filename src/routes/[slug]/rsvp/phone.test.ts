import { afterAll, expect, it, vi } from 'vitest';
import type { Cookies } from '@sveltejs/kit';
import { getDb } from '#lib/server/db/client.ts';
import { createInvitation, publishInvitation, saveDraft } from '#lib/server/invitations.ts';
import { listRsvps } from '#lib/server/rsvps.ts';
import { migratedD1 } from '#lib/server/test-d1.ts';
import { load as overview } from '../../dashboard/[id]/+page.server.ts';
import { POST } from './+server.ts';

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
		partner1: 'Avery Example', partner2: '', date: '2027-02-13', region: 'US'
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
	const reply = (phone: string, count: number) => POST({
		locals: { db },
		params: { slug: draft.slug },
		cookies,
		request: new Request(`https://example.test/${draft.slug}/rsvp`, {
			method: 'POST',
			body: JSON.stringify({ name: 'Test Guest', phone, events: { wedding: count }, turnstileToken: 'test-turnstile-token' })
		})
	} as Parameters<typeof POST>[0]);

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
});
