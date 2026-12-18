/**
 * The cutover to @authfn/oauth-provider (migration 0011): OAuth connections made before it are
 * revoked, not migrated; personal agent tokens keep working; revoked apps can register again and
 * the host approves them again.
 */
import { generatePkcePair } from '@superfunctions/oauth-core';
import { createApiKey } from 'authfn/core/api-keys';
import { expect, it, vi } from 'vitest';
import { authenticateAgent, createAgentToken, keyConfig, MCP_SCOPE, TOKEN_PREFIX } from '#lib/server/agent-tokens.ts';
import { getDb } from '#lib/server/db/client.ts';
import { verifyMcpAccessToken } from '#lib/server/oauth.ts';
import { migratedD1 } from '#lib/server/test-d1.ts';
import { oauthHarness, TEST_ORIGIN, TEST_REDIRECT } from '#lib/server/test-oauth.ts';

const worker = vi.hoisted(() => {
	const platform = { env: {} as Record<string, unknown> };
	(globalThis as Record<string, unknown>).__sveltekit_cloudflare_platform = platform;
	return platform;
});
const { POST: mcpPost } = await import('./+server.ts');
const { GET: legacyOAuthGet, POST: legacyOAuthPost } = await import('../oauth/[endpoint]/+server.ts');

const OWNER = 'test-host';
const OLD_CLIENT = '00000000-0000-4000-8000-000000000001';
const OLD_GRANT = '00000000-0000-4000-8000-000000000002';

it('revokes every pre-cutover OAuth grant, token and client, and keeps personal tokens working', async () => {
	const seeded: { personal?: string; access?: string; refresh?: string } = {};
	const d1 = await migratedD1({
		before: '0011',
		async seed(d1) {
			const db = getDb(d1);
			const now = Date.now();
			await d1.prepare('INSERT INTO authfn_users (id, primary_email, created_at, updated_at) VALUES (?, ?, 0, 0)').bind(OWNER, 'test-host@example.com').run();
			const personal = await createAgentToken(db, OWNER, 'Test personal agent');
			if (!personal.ok) throw new Error('personal token');
			seeded.personal = personal.token;
			const legacy = (kind: 'access' | 'refresh', ttl: number) =>
				createApiKey(
					keyConfig(db),
					{ userId: OWNER, name: 'Claude', scopes: [MCP_SCOPE], metadata: { kind, label: 'Claude', grantId: OLD_GRANT }, expiresAt: new Date(now + ttl) },
					{ secretPrefix: TOKEN_PREFIX }
				);
			const access = await legacy('access', 60 * 60 * 1000);
			const refresh = await legacy('refresh', 30 * 24 * 60 * 60 * 1000);
			seeded.access = access.secret;
			seeded.refresh = refresh.secret;
			await d1
				.prepare('INSERT INTO oauth_clients (id, metadata, created_at) VALUES (?, ?, ?)')
				.bind(OLD_CLIENT, JSON.stringify({ client_name: 'Claude', redirect_uris: [TEST_REDIRECT] }), now)
				.run();
			await d1
				.prepare('INSERT INTO oauth_codes (code_hash, client_id, owner_id, redirect_uri, code_challenge, client_name, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
				.bind('test-code-hash', OLD_CLIENT, OWNER, TEST_REDIRECT, 'test-challenge', 'Claude', now + 60_000)
				.run();
			await d1
				.prepare(
					'INSERT INTO oauth_grants (id, owner_id, client_id, client_name, refresh_key_id, access_key_id, created_at, refreshed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
				)
				.bind(OLD_GRANT, OWNER, OLD_CLIENT, 'Claude', refresh.keyId, access.keyId, now, now)
				.run();
		}
	});
	const harness = await oauthHarness({ d1 });
	const { db, token } = harness;
	Object.assign(worker.env, { DB: d1, PUBLIC_ORIGIN: TEST_ORIGIN });

	// The old tables are gone, every old OAuth key reads back as revoked, the personal token is not.
	const tables = await d1.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('oauth_clients', 'oauth_codes', 'oauth_grants')").all();
	expect(tables.results).toEqual([]);
	const keys = (
		await d1.prepare("SELECT json_extract(metadata, '$.kind') AS kind, revoked_at FROM authfn_api_keys WHERE user_id = ? ORDER BY kind").bind(OWNER).all()
	).results as { kind: string; revoked_at: number | null }[];
	expect(keys.map((k) => [k.kind, k.revoked_at !== null])).toEqual([
		['access', true],
		['refresh', true],
		['token', false]
	]);
	expect(await authenticateAgent(db, seeded.personal!)).toMatchObject({ ownerId: OWNER, name: 'Test personal agent' });

	// The old client ID no longer exists, so a refresh with it is invalid_client: MCP clients then
	// drop their registration and register again. The old refresh token itself is invalid_grant,
	// whichever client presents it, at the new token endpoint and the old one.
	expect(await token({ grant_type: 'refresh_token', refresh_token: seeded.refresh!, client_id: OLD_CLIENT })).toMatchObject({
		status: 400,
		body: { error: 'invalid_client' }
	});
	const { body: newClient } = await harness.register();
	const refresh = { grant_type: 'refresh_token', refresh_token: seeded.refresh!, client_id: newClient.client_id };
	expect(await token(refresh)).toMatchObject({ status: 400, body: { error: 'invalid_grant' } });
	const legacyUrl = new URL('/oauth/token', TEST_ORIGIN);
	const legacy = await legacyOAuthPost({
		request: new Request(legacyUrl, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(refresh) }),
		url: legacyUrl,
		locals: { auth: harness.server, db }
	} as never);
	expect(legacy.status).toBe(400);
	expect(((await legacy.json()) as { error: string }).error).toBe('invalid_grant');

	// A pre-cutover access token gets 401 with a challenge, so the client registers again.
	const mcpUrl = new URL('/mcp', TEST_ORIGIN);
	const call = (credential: string) =>
		mcpPost({
			request: new Request(mcpUrl, {
				method: 'POST',
				headers: { authorization: `Bearer ${credential}`, accept: 'application/json, text/event-stream', 'content-type': 'application/json' },
				body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } } })
			}),
			url: mcpUrl,
			locals: { db },
			fetch
		} as never);
	const denied = await call(seeded.access!);
	expect(denied.status).toBe(401);
	const challenge = denied.headers.get('www-authenticate') ?? '';
	expect(challenge).toMatch(/^Bearer /);
	expect(challenge).toContain('error="invalid_token"');
	expect(challenge).toContain('resource_metadata="https://deargather.test/.well-known/oauth-protected-resource/mcp"');
	expect((await call(seeded.personal!)).status).toBe(200);

	// The old client ID is unknown; the app registers again and the host approves it again.
	const { authorize, authorizeQuery, signIn, connect } = harness;
	const host = await signIn('test-host@example.com');
	const stale = await authorize(authorizeQuery(OLD_CLIENT, generatePkcePair().codeChallenge), host);
	expect(stale.status).toBe(400);
	const reconnected = await connect(host);
	expect(reconnected.tokens.status).toBe(200);
	expect(await verifyMcpAccessToken(db, TEST_ORIGIN, reconnected.tokens.body.access_token)).not.toBeNull();
	expect((await call(reconnected.tokens.body.access_token)).status).toBe(200);
});

it('the older /oauth paths keep the body limit and never redirect off DearGather on authorize', async () => {
	const harness = await oauthHarness();
	Object.assign(worker.env, { DB: harness.d1, PUBLIC_ORIGIN: TEST_ORIGIN });
	const call = (path: string, init?: RequestInit) => {
		const url = new URL(path, TEST_ORIGIN);
		return legacyOAuthPost({ request: new Request(url, init), url, locals: { auth: harness.server, db: harness.db } } as never);
	};
	// A streamed body with no Content-Length is cut off at 64 KB.
	const big = new ReadableStream({
		start(controller) {
			for (let i = 0; i < 20; i++) controller.enqueue(new Uint8Array(8 * 1024));
			controller.close();
		}
	});
	const tooLarge = await call('/oauth/register', { method: 'POST', headers: { 'content-type': 'application/json' }, body: big, duplex: 'half' } as RequestInit);
	expect(tooLarge.status).toBe(413);

	const { body: client } = await harness.register();
	const query = harness.authorizeQuery(client.client_id, generatePkcePair().codeChallenge, TEST_REDIRECT, { response_type: 'token' });
	const url = new URL(`/oauth/authorize?${query}`, TEST_ORIGIN);
	const res = await legacyOAuthGet({ request: new Request(url), url, locals: { auth: harness.server, db: harness.db } } as never);
	expect(res.status).toBe(400);
	expect(res.headers.get('location')).toBeNull();
});

it('an unknown OAuth path is not rate-limited or counted', async () => {
	const harness = await oauthHarness();
	Object.assign(worker.env, { DB: harness.d1, PUBLIC_ORIGIN: TEST_ORIGIN });
	const url = new URL('/oauth/constructor', TEST_ORIGIN);
	const res = await legacyOAuthPost({ request: new Request(url, { method: 'POST' }), url, locals: { auth: harness.server, db: harness.db } } as never);
	expect(res.status).toBe(404);
	const { oauthRateLimit } = await import('#lib/server/oauth-route.ts');
	expect(await oauthRateLimit(new Request(new URL('/auth/oauth/constructor', TEST_ORIGIN), { method: 'POST' }), 'constructor')).toBeNull();
	expect((await harness.d1.prepare('SELECT count(*) AS n FROM rate_limits').first<{ n: number }>())!.n).toBe(0);
});

it('the /auth/oauth endpoints keep the body limit, and a rate-limited answer is readable cross-origin', async () => {
	const harness = await oauthHarness();
	Object.assign(worker.env, { DB: harness.d1, PUBLIC_ORIGIN: TEST_ORIGIN });
	const { fallback } = await import('../auth/[...path]/+server.ts');
	const call = (path: string, init: RequestInit) => {
		const url = new URL(path, TEST_ORIGIN);
		return fallback({ request: new Request(url, init), url, locals: { auth: harness.server, db: harness.db } } as never);
	};
	const big = new ReadableStream({
		start(controller) {
			for (let i = 0; i < 20; i++) controller.enqueue(new Uint8Array(8 * 1024));
			controller.close();
		}
	});
	expect((await call('/auth/oauth/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: big, duplex: 'half' } as RequestInit)).status).toBe(413);

	const register = () =>
		call('/auth/oauth/register', {
			method: 'POST',
			headers: { 'content-type': 'application/json', 'cf-connecting-ip': '192.0.2.1' },
			body: JSON.stringify({ client_name: 'Test', redirect_uris: [TEST_REDIRECT] })
		});
	for (let i = 0; i < 20; i++) expect((await register()).status).toBe(201);
	const limited = await register();
	expect(limited.status).toBe(429);
	expect(limited.headers.get('access-control-allow-origin')).toBe('*');
	expect(limited.headers.get('access-control-expose-headers')).toBe('retry-after');
});

it('an OAuth body that takes longer than 5 seconds to arrive is refused', async () => {
	const harness = await oauthHarness();
	Object.assign(worker.env, { DB: harness.d1, PUBLIC_ORIGIN: TEST_ORIGIN });
	vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
	try {
		const url = new URL('/oauth/register', TEST_ORIGIN);
		const slow = new ReadableStream({ start: (controller) => controller.enqueue(new TextEncoder().encode('{')) });
		const pending = Promise.resolve(legacyOAuthPost({
			request: new Request(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: slow, duplex: 'half' } as RequestInit),
			url,
			locals: { auth: harness.server, db: harness.db }
		} as never));
		let settled = false;
		void pending.finally(() => (settled = true));
		// Steps of fake time until the read gives up (the request awaits other work before reading).
		for (let i = 0; i < 20 && !settled; i++) await vi.advanceTimersByTimeAsync(1000);
		expect((await pending).status).toBe(408);
	} finally {
		vi.useRealTimers();
	}
}, 30_000); // builds an OAuth database and steps fake time; a busy full-suite run needs more than the default 5 s
