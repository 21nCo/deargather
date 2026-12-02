import { createApiKey } from 'authfn/core/api-keys';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAgentToken, keyConfig, MCP_SCOPE, TOKEN_PREFIX } from '#lib/server/agent-tokens.ts';
import { oauthHarness, TEST_ORIGIN } from '#lib/server/test-oauth.ts';

const worker = vi.hoisted(() => {
	const platform = { env: {} as Record<string, unknown> };
	(globalThis as Record<string, unknown>).__sveltekit_cloudflare_platform = platform;
	return platform;
});
const { POST } = await import('./+server.ts');

afterEach(() => vi.useRealTimers());

async function setup(origin = TEST_ORIGIN) {
	const harness = await oauthHarness();
	const url = new URL('/mcp', origin);
	Object.assign(worker.env, { DB: harness.d1, PUBLIC_ORIGIN: origin });

	async function rpc(credential: string, message: Record<string, unknown>, requestOrigin = origin) {
		const request = new Request(url, {
			method: 'POST',
			headers: {
				authorization: `Bearer ${credential}`,
				origin: requestOrigin,
				accept: 'application/json, text/event-stream',
				'content-type': 'application/json',
				'mcp-protocol-version': '2025-06-18'
			},
			body: JSON.stringify({ jsonrpc: '2.0', id: 1, ...message })
		});
		return POST({ request, url, locals: { db: harness.db }, fetch } as never);
	}
	const initialize = (credential: string, requestOrigin?: string) =>
		rpc(credential, { method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test-agent', version: '1' } } }, requestOrigin);

	return { ...harness, url, rpc, initialize };
}

describe('/mcp authentication', () => {
	it('accepts personal agent tokens, which have no expiry', async () => {
		const { db, signIn, initialize } = await setup();
		const host = await signIn('host@example.com');
		const personal = await createAgentToken(db, host.userId, 'Test personal agent');
		if (!personal.ok) throw new Error('Could not create the test credential');
		expect((await initialize(personal.token)).status).toBe(200);
		expect((await initialize(personal.token, 'https://guest.example')).status).toBe(403);
	});

	it('serves a connected app end to end: tool call, refresh, revoke', async () => {
		const { signIn, connect, token, call, rpc, initialize } = await setup();
		const host = await signIn('host@example.com');
		const { client, tokens } = await connect(host);
		expect(tokens.body.access_token.startsWith(TOKEN_PREFIX)).toBe(false);
		expect((await initialize(tokens.body.access_token)).status).toBe(200);
		const listed = await rpc(tokens.body.access_token, { method: 'tools/call', params: { name: 'list_invitations', arguments: {} } });
		expect(listed.status).toBe(200);
		const body = (await listed.json()) as { result?: { isError?: boolean } };
		expect(body.result).toBeDefined();
		expect(body.result?.isError).not.toBe(true);

		const refreshed = await token({ grant_type: 'refresh_token', refresh_token: tokens.body.refresh_token, client_id: client.client_id });
		expect(refreshed.status).toBe(200);
		expect((await initialize(refreshed.body.access_token)).status).toBe(200);

		await call('/auth/oauth/revoke', {
			method: 'POST',
			headers: { 'content-type': 'application/x-www-form-urlencoded' },
			body: new URLSearchParams({ token: refreshed.body.refresh_token, client_id: client.client_id })
		});
		const revoked = await initialize(refreshed.body.access_token);
		expect(revoked.status).toBe(401);
		expect(revoked.headers.get('www-authenticate')).toMatch(/^Bearer .*resource_metadata=/);
	});

	it('rejects an expired access token and one issued for another server’s /mcp', async () => {
		const { signIn, connect, initialize } = await setup();
		const host = await signIn('host@example.com');
		const { tokens } = await connect(host);

		// The same token presented to a DearGather at another origin: the audience doesn't match.
		Object.assign(worker.env, { PUBLIC_ORIGIN: 'https://other.deargather.test' });
		expect((await initialize(tokens.body.access_token)).status).toBe(401);
		Object.assign(worker.env, { PUBLIC_ORIGIN: TEST_ORIGIN });

		vi.useFakeTimers({ now: Date.now() + 2 * 60 * 60 * 1000, toFake: ['Date'] });
		const expired = await initialize(tokens.body.access_token);
		expect(expired.status).toBe(401);
		expect(expired.headers.get('www-authenticate')).toMatch(/invalid_token/);
	});

	it('rejects OAuth tokens DearGather issued as API keys before the provider, even unexpired', async () => {
		const { db, signIn, initialize } = await setup();
		const host = await signIn('host@example.com');
		for (const kind of ['access', 'refresh']) {
			const legacy = await createApiKey(
				keyConfig(db),
				{ userId: host.userId, name: 'Test OAuth client', scopes: [MCP_SCOPE], metadata: { kind, label: 'Test OAuth client', grantId: 'test-grant' }, expiresAt: new Date(Date.now() + 60_000) },
				{ secretPrefix: TOKEN_PREFIX }
			);
			const res = await initialize(legacy.secret);
			expect(res.status, kind).toBe(401);
			expect(res.headers.get('www-authenticate'), kind).toMatch(/^Bearer /);
		}
	});
});
