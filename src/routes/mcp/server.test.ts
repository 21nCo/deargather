import { expect, it, vi } from 'vitest';
import { createAgentToken, issueKey } from '#lib/server/agent-tokens.ts';
import { getDb } from '#lib/server/db/client.ts';
import { migratedD1 } from '#lib/server/test-d1.ts';

const worker = vi.hoisted(() => {
	const platform = { env: {} as Record<string, unknown> };
	(globalThis as Record<string, unknown>).__sveltekit_cloudflare_platform = platform;
	return platform;
});
const { POST } = await import('./+server.ts');

it('allows personal agent keys without an expiry and requires expiry for OAuth access keys', async () => {
	const d1 = await migratedD1();
	const db = getDb(d1);
	const owner = 'test-host';
	await d1.prepare('INSERT INTO authfn_users (id, primary_email, created_at, updated_at) VALUES (?, ?, 0, 0)')
		.bind(owner, 'test-host@example.com')
		.run();
	const url = new URL('https://deargather.test/mcp');
	Object.assign(worker.env, { DB: d1, PUBLIC_ORIGIN: url.origin });

	async function initialize(credential: string, origin = url.origin) {
		const request = new Request(url, {
			method: 'POST',
			headers: {
				authorization: `Bearer ${credential}`,
				origin,
				accept: 'application/json, text/event-stream',
				'content-type': 'application/json'
			},
			body: JSON.stringify({
				jsonrpc: '2.0',
				id: 1,
				method: 'initialize',
				params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test-agent', version: '1' } }
			})
		});
		return POST({ request, url, locals: { db }, fetch } as never);
	}

	const personal = await createAgentToken(db, owner, 'Test personal agent');
	if (!personal.ok) throw new Error('Could not create the test credential');
	expect((await initialize(personal.token)).status).toBe(200);
	expect((await initialize(personal.token, 'https://guest.example')).status).toBe(403);

	const noExpiry = await issueKey(db, owner, { name: 'Test OAuth client', kind: 'access', grantId: 'test-grant' });
	expect((await initialize(noExpiry.secret)).status).toBe(401);
	const validAccess = await issueKey(db, owner, {
		name: 'Test OAuth client', kind: 'access', grantId: 'test-grant', expiresAt: new Date(Date.now() + 60_000)
	});
	expect((await initialize(validAccess.secret)).status).toBe(200);
});
