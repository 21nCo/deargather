import { expect, it, vi } from 'vitest';
import { getDb } from '#lib/server/db/client.ts';
import { listInvitations } from '#lib/server/invitations.ts';
import { migratedD1 } from '#lib/server/test-d1.ts';
import { actions } from './+page.server.ts';
import source from './+page.svelte?raw';

vi.mock('#lib/server/guard.ts', () => ({
	requireHost: ({ locals }: { locals: App.Locals }) => ({ id: 'test-host', db: locals.db })
}));

it.each([
	['en-US', 'America/Chicago', 'US', 'America/Chicago'],
	['en-IN', 'Asia/Kolkata', 'IN', 'Asia/Kolkata'],
	['en-GB', 'Europe/London', 'IN', 'Europe/London'],
	['en-US-u-hc-h23', 'not-a-time-zone', 'IN', 'Asia/Kolkata'],
	['not a locale-US', undefined, 'IN', 'Asia/Kolkata'],
	[undefined, undefined, 'IN', 'Asia/Kolkata']
])('creates a draft for browser locale %s and zone %s', async (lang, timezone, region, expectedZone) => {
	const d1 = await migratedD1();
	await d1.prepare(
		"INSERT INTO authfn_users (id, primary_email, created_at, updated_at) VALUES ('test-host', 'host@example.test', 0, 0)"
	).run();
	const db = getDb(d1);
	const form = new FormData();
	form.set('partner1', 'Avery');
	form.set('date', '2027-02-13');
	if (lang !== undefined) form.set('locale', lang);
	if (timezone !== undefined) form.set('timezone', timezone);
	const request = new Request('https://example.test/dashboard?/create', { method: 'POST', body: form });

	await expect(actions.create({ request, locals: { db } } as Parameters<typeof actions.create>[0]))
		.rejects.toMatchObject({ status: 303, location: expect.stringMatching(/^\/dashboard\//) });
	const rows = await listInvitations(db, 'test-host');
	expect(rows).toHaveLength(1);
	expect(rows[0].content).toMatchObject({ region, timezone: expectedZone });
});

it('shows only neutral examples in the new-invitation form', () => {
	// A new invitation always starts with the invocation None.
	const examples = [...source.matchAll(/\splaceholder=("[^"]*"|\{[^}]*\})/g)].map((m) => m[1]);
	expect(examples).toEqual(['"Alex"', '"Sam"']);
});
