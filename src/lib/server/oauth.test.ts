import { generatePkcePair } from '@superfunctions/oauth-core';
import { sql } from 'drizzle-orm';
import { describe, expect, it, vi } from 'vitest';
import { authenticateAgent, authenticateKey } from './agent-tokens.ts';
import { getDb } from './db/client.ts';
import { authorizationHandler, authorizeEndpoint, consentRequest, disconnectGrant, issueCode, listGrants, MAX_GRANTS, REFRESH_TOKEN_SECONDS } from './oauth.ts';
import { createAgentToken } from './agent-tokens.ts';
import { migratedD1 } from './test-d1.ts';

const ORIGIN = 'https://deargather.co';
const REDIRECT = 'https://claude.ai/api/mcp/auth_callback';

async function setup() {
	const d1 = await migratedD1();
	const db = getDb(d1);
	await d1
		.prepare("INSERT INTO authfn_users (id, primary_email, created_at, updated_at) VALUES ('u1', 'a@example.com', 0, 0), ('u2', 'b@example.com', 0, 0)")
		.bind()
		.run();
	const handle = authorizationHandler(db, ORIGIN);

	const register = async (metadata: Record<string, unknown> = {}) => {
		const res = await handle(
			new Request(`${ORIGIN}/oauth/register`, {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({
					client_name: 'Claude',
					redirect_uris: [REDIRECT],
					grant_types: ['authorization_code', 'refresh_token'],
					response_types: ['code'],
					token_endpoint_auth_method: 'none',
					...metadata
				})
			})
		);
		return { status: res.status, body: (await res.json()) as Record<string, string> };
	};

	const token = async (params: Record<string, string>) => {
		const res = await handle(
			new Request(`${ORIGIN}/oauth/token`, {
				method: 'POST',
				headers: { 'content-type': 'application/x-www-form-urlencoded' },
				body: new URLSearchParams(params)
			})
		);
		return { status: res.status, body: (await res.json()) as Record<string, string> };
	};

	/** Register, authorize, approve as `owner` and exchange the code: what a client does to connect. */
	const connect = async (owner = 'u1', registered?: Record<string, string>) => {
		const client = registered ?? (await register()).body;
		const pkce = generatePkcePair();
		const query = new URLSearchParams({
			response_type: 'code',
			client_id: client.client_id,
			redirect_uri: REDIRECT,
			code_challenge: pkce.codeChallenge,
			code_challenge_method: 'S256',
			state: 'xyz',
			scope: 'deargather:mcp',
			resource: `${ORIGIN}/mcp`
		});
		const authorize = await authorizeEndpoint(db, ORIGIN, new URL(`${ORIGIN}/oauth/authorize?${query}`));
		expect(authorize.status).toBe(302);
		const consentUrl = new URL(authorize.headers.get('location')!);
		expect(consentUrl.pathname).toBe('/oauth/consent');
		const consent = await consentRequest(db, ORIGIN, consentUrl.searchParams);
		if ('error' in consent) throw new Error(consent.error);
		const code = await issueCode(db, owner, consent);
		const tokens = await token({
			grant_type: 'authorization_code',
			code,
			redirect_uri: REDIRECT,
			client_id: client.client_id,
			code_verifier: pkce.codeVerifier,
			resource: `${ORIGIN}/mcp`
		});
		return { client, pkce, code, consent, tokens };
	};

	return { db, d1, handle, register, token, connect };
}

describe('OAuth for MCP clients', () => {
	it('publishes metadata for the authorization server', async () => {
		const { handle } = await setup();
		const res = await handle(new Request(`${ORIGIN}/.well-known/oauth-authorization-server`));
		const meta = (await res.json()) as Record<string, unknown>;
		expect(meta).toMatchObject({
			issuer: ORIGIN,
			authorization_endpoint: `${ORIGIN}/oauth/authorize`,
			token_endpoint: `${ORIGIN}/oauth/token`,
			registration_endpoint: `${ORIGIN}/oauth/register`,
			code_challenge_methods_supported: ['S256']
		});
	});

	it('connects an app: register, consent, code, tokens', async () => {
		const { db, connect } = await setup();
		const { tokens, consent } = await connect();
		expect(consent).toMatchObject({ name: 'Claude', redirectHost: 'claude.ai' });
		expect(tokens.status).toBe(200);
		expect(tokens.body).toMatchObject({ token_type: 'Bearer', expires_in: 3600, scope: 'deargather:mcp' });
		const agent = await authenticateAgent(db, tokens.body.access_token);
		expect(agent).toMatchObject({ ownerId: 'u1', name: 'Claude' });
		expect(agent!.expiresAt).toBeGreaterThan(Date.now() / 1000);
		// A refresh token isn't an access token.
		expect(await authenticateAgent(db, tokens.body.refresh_token)).toBeUndefined();
		expect(await listGrants(db, 'u1')).toHaveLength(1);
	});

	it('accepts a code once, from the app it was issued to, with the right verifier', async () => {
		const { connect, token, register } = await setup();
		const { client, pkce, code } = await connect();
		const reuse = await token({
			grant_type: 'authorization_code',
			code,
			redirect_uri: REDIRECT,
			client_id: client.client_id,
			code_verifier: pkce.codeVerifier
		});
		expect(reuse.body.error).toBe('invalid_grant');

		// A code (already exchanged here) can't be redeemed by another app either.
		const { body: other } = await register();
		const { code: code2, pkce: pkce2 } = await connect();
		const wrongClient = await token({
			grant_type: 'authorization_code',
			code: code2,
			redirect_uri: REDIRECT,
			client_id: other.client_id,
			code_verifier: pkce2.codeVerifier
		});
		expect(wrongClient.body.error).toBe('invalid_grant');
	});

	it('rejects a wrong PKCE verifier', async () => {
		const { db, register, token } = await setup();
		const { body: client } = await register();
		const pkce = generatePkcePair();
		const query = new URLSearchParams({
			response_type: 'code',
			client_id: client.client_id,
			redirect_uri: REDIRECT,
			code_challenge: pkce.codeChallenge,
			code_challenge_method: 'S256',
			state: 's'
		});
		const consentUrl = new URL((await authorizeEndpoint(db, ORIGIN, new URL(`${ORIGIN}/oauth/authorize?${query}`))).headers.get('location')!);
		const consent = await consentRequest(db, ORIGIN, consentUrl.searchParams);
		if ('error' in consent) throw new Error(consent.error);
		const code = await issueCode(db, 'u1', consent);
		const bad = await token({
			grant_type: 'authorization_code',
			code,
			redirect_uri: REDIRECT,
			client_id: client.client_id,
			code_verifier: generatePkcePair().codeVerifier
		});
		expect(bad.body.error).toBe('invalid_grant');
	});

	it('refuses consent for a redirect the app did not register', async () => {
		const { db, register } = await setup();
		const { body: client } = await register();
		const query = new URLSearchParams({
			response_type: 'code',
			client_id: client.client_id,
			redirect_uri: 'https://evil.example/callback',
			code_challenge: generatePkcePair().codeChallenge,
			code_challenge_method: 'S256',
			state: 's'
		});
		expect(await consentRequest(db, ORIGIN, query)).toHaveProperty('error');
		query.set('redirect_uri', REDIRECT);
		query.delete('state');
		expect(await consentRequest(db, ORIGIN, query)).toHaveProperty('error');
	});

	it('rotates refresh tokens; a used one stops working, and racing refreshes yield one winner', async () => {
		const { db, connect, token } = await setup();
		const { client, tokens } = await connect();
		const refreshed = await token({ grant_type: 'refresh_token', refresh_token: tokens.body.refresh_token, client_id: client.client_id });
		expect(refreshed.status).toBe(200);
		expect(refreshed.body.refresh_token).not.toBe(tokens.body.refresh_token);
		expect(await authenticateAgent(db, refreshed.body.access_token)).toBeDefined();
		// The previous pair is revoked.
		expect(await authenticateAgent(db, tokens.body.access_token)).toBeUndefined();
		expect((await token({ grant_type: 'refresh_token', refresh_token: tokens.body.refresh_token, client_id: client.client_id })).body.error).toBe(
			'invalid_grant'
		);

		const race = await Promise.all(
			Array.from({ length: 4 }, () => token({ grant_type: 'refresh_token', refresh_token: refreshed.body.refresh_token, client_id: client.client_id }))
		);
		const winners = race.filter((r) => r.status === 200);
		expect(winners).toHaveLength(1);
		expect(await authenticateAgent(db, winners[0].body.access_token)).toBeDefined();
		for (const loser of race.filter((r) => r.status !== 200)) expect(loser.body.error).toBe('invalid_grant');
		// One current access and refresh key remain.
		const rows = await db.all<{ n: number }>(sql`SELECT count(*) AS n FROM authfn_api_keys WHERE revoked_at IS NULL`);
		expect(Number(rows[0].n)).toBe(2);
	});

	it('refuses a refresh token presented by another app', async () => {
		const { connect, token, register } = await setup();
		const { tokens } = await connect();
		const { body: other } = await register();
		expect((await token({ grant_type: 'refresh_token', refresh_token: tokens.body.refresh_token, client_id: other.client_id })).body.error).toBe(
			'invalid_grant'
		);
	});

	it('disconnecting an app revokes its tokens', async () => {
		const { db, connect, token } = await setup();
		const { client, tokens } = await connect();
		const [grant] = await listGrants(db, 'u1');
		expect(await disconnectGrant(db, 'u2', grant.id)).toBe(false);
		expect(await disconnectGrant(db, 'u1', grant.id)).toBe(true);
		expect(await authenticateAgent(db, tokens.body.access_token)).toBeUndefined();
		expect(await authenticateKey(db, tokens.body.refresh_token)).toBeUndefined();
		expect((await token({ grant_type: 'refresh_token', refresh_token: tokens.body.refresh_token, client_id: client.client_id })).body.error).toBe(
			'invalid_grant'
		);
	});

	it('revoking a refresh token at the revocation endpoint disconnects the app', async () => {
		const { db, connect, handle } = await setup();
		const { client, tokens } = await connect();
		const res = await handle(
			new Request(`${ORIGIN}/oauth/revoke`, {
				method: 'POST',
				headers: { 'content-type': 'application/x-www-form-urlencoded' },
				body: new URLSearchParams({ token: tokens.body.refresh_token, client_id: client.client_id })
			})
		);
		expect(res.status).toBe(200);
		expect(await listGrants(db, 'u1')).toHaveLength(0);
		expect(await authenticateAgent(db, tokens.body.access_token)).toBeUndefined();
	});

	it('limits how many apps a host can connect', async () => {
		const { db, d1, connect } = await setup();
		const now = Date.now();
		for (let i = 0; i < MAX_GRANTS - 1; i++) {
			await d1
				.prepare(
					'INSERT INTO oauth_grants (id, owner_id, client_id, client_name, refresh_key_id, access_key_id, created_at, refreshed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
				)
				.bind(`g${i}`, 'u1', 'c', 'App', 'r', 'a', now, now)
				.run();
		}
		expect((await connect()).tokens.status).toBe(200);
		const over = await connect();
		expect(over.tokens.body.error).toBe('invalid_grant');
		expect(await listGrants(db, 'u1')).toHaveLength(MAX_GRANTS);
		expect((await connect('u2')).tokens.status).toBe(200);
	});

	it('never redirects an invalid authorization request (no open redirect through registered URIs)', async () => {
		const { db, register } = await setup();
		const { body: client } = await register({ redirect_uris: ['https://evil.example/x'] });
		for (const params of <Record<string, string>[]>[
			{ response_type: 'code', client_id: client.client_id, redirect_uri: 'https://evil.example/x' },
			{
				response_type: 'token',
				client_id: client.client_id,
				redirect_uri: 'https://evil.example/x',
				code_challenge: generatePkcePair().codeChallenge,
				code_challenge_method: 'S256',
				state: 's'
			},
			{ response_type: 'code', client_id: 'unknown', redirect_uri: 'https://evil.example/x' }
		]) {
			const res = await authorizeEndpoint(db, ORIGIN, new URL(`${ORIGIN}/oauth/authorize?${new URLSearchParams(params)}`));
			expect(res.status).toBe(400);
			expect(res.headers.get('location')).toBeNull();
			expect(await res.text()).toMatch(/Can't connect/);
		}
	});

	it('accepts long names in any script', async () => {
		const { db, register, connect } = await setup();
		const telugu = 'తెలుగు'.repeat(20);
		const created = await createAgentToken(db, 'u1', 'हिन्दी'.repeat(15));
		expect(created.ok).toBe(true);
		const { body: client } = await register({ client_name: telugu });
		const { tokens } = await connect('u1', client);
		expect(tokens.status).toBe(200);
		expect((await listGrants(db, 'u1'))[0].clientName).toBe(telugu.slice(0, 60));
		expect((await authenticateAgent(db, tokens.body.access_token))!.name).toBe(telugu.slice(0, 60));
	});

	it("replaces an app's earlier grant when it reconnects, and drops grants whose refresh token expired", async () => {
		const { db, d1, register, connect } = await setup();
		const { body: client } = await register();
		// Reconnects within the same millisecond still replace the earlier grant.
		vi.useFakeTimers({ now: Date.now(), toFake: ['Date'] });
		const first = await connect('u1', client);
		const second = await connect('u1', client);
		vi.useRealTimers();
		expect(await listGrants(db, 'u1')).toHaveLength(1);
		expect(await authenticateAgent(db, first.tokens.body.access_token)).toBeUndefined();
		expect(await authenticateAgent(db, second.tokens.body.access_token)).toBeDefined();

		// Two reconnects at the same moment: exactly one grant survives, and its tokens work.
		const [a, b] = await Promise.all([connect('u1', client), connect('u1', client)]);
		const left = await listGrants(db, 'u1');
		expect(left).toHaveLength(1);
		const working = [await authenticateAgent(db, a.tokens.body.access_token), await authenticateAgent(db, b.tokens.body.access_token)].filter(Boolean);
		expect(working).toHaveLength(1);
		expect(await authenticateAgent(db, second.tokens.body.access_token)).toBeUndefined();

		const old = Date.now() - REFRESH_TOKEN_SECONDS * 1000 - 1000;
		for (let i = 0; i < MAX_GRANTS; i++) {
			await d1
				.prepare(
					'INSERT INTO oauth_grants (id, owner_id, client_id, client_name, refresh_key_id, access_key_id, created_at, refreshed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
				)
				.bind(`dead${i}`, 'u1', `c${i}`, 'Old app', 'r', 'a', old, old)
				.run();
		}
		expect(await listGrants(db, 'u1')).toHaveLength(1);
		expect((await connect()).tokens.status).toBe(200);
		expect(await listGrants(db, 'u1')).toHaveLength(2);
	});

	it('accepts the localhost callbacks Claude Code and other local clients register', async () => {
		const { register } = await setup();
		for (const uri of ['http://localhost:51234/callback', 'http://127.0.0.1:51234/callback', 'cursor://anysphere.cursor-mcp/oauth/callback']) {
			const reg = await register({ redirect_uris: [uri] });
			expect(reg.status, uri).toBe(201);
		}
		for (const uri of ['http://example.com/callback', 'http://localhost.evil.example/cb', 'javascript:alert(1)']) {
			expect((await register({ redirect_uris: [uri] })).status, uri).toBe(400);
		}
	});
});
