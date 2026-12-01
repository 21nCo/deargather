import { expect, it, vi } from 'vitest';
import { getDb } from '#lib/server/db/client.ts';
import { listInvitations } from '#lib/server/invitations.ts';
import { migratedD1 } from '#lib/server/test-d1.ts';
import { actions } from './+page.server.ts';

vi.mock('#lib/server/guard.ts', () => ({
	requireHost: ({ locals }: { locals: App.Locals }) => ({ id: 'test-host', db: locals.db })
}));

it.each([
	['en-US', 'US'],
	['en-IN', 'IN'],
	['en-GB', 'IN'],
	['en-US-u-hc-h23', 'IN'],
	['not a locale-US', 'IN'],
	[undefined, 'IN']
])('creates the expected region for browser locale %s', async (lang, region) => {
	const d1 = await migratedD1();
	await d1.prepare(
		"INSERT INTO authfn_users (id, primary_email, created_at, updated_at) VALUES ('test-host', 'host@example.test', 0, 0)"
	).run();
	const db = getDb(d1);
	const form = new FormData();
	form.set('partner1', 'Avery Example');
	form.set('date', '2027-02-13');
	if (lang !== undefined) form.set('locale', lang);
	const request = new Request('https://example.test/dashboard?/create', { method: 'POST', body: form });

	await expect(actions.create({ request, locals: { db } } as Parameters<typeof actions.create>[0]))
		.rejects.toMatchObject({ status: 303, location: expect.stringMatching(/^\/dashboard\//) });
	const rows = await listInvitations(db, 'test-host');
	expect(rows).toHaveLength(1);
	expect(rows[0].content.region).toBe(region);
});
