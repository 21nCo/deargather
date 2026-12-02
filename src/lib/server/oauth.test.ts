import { generatePkcePair } from '@superfunctions/oauth-core';
import { describe, expect, it } from 'vitest';
import { consentInfo, decide, disconnectApp, listConnectedApps, REDIRECT_POLICY, verifyMcpAccessToken } from './oauth.ts';
import { oauthHarness, TEST_ORIGIN, TEST_REDIRECT } from './test-oauth.ts';

describe('MCP OAuth on the AuthFn provider', () => {
	it('publishes the provider metadata for this issuer', async () => {
		const { call } = await oauthHarness();
		const meta = (await (await call('/auth/.well-known/oauth-authorization-server')).json()) as Record<string, unknown>;
		expect(meta).toMatchObject({
			issuer: TEST_ORIGIN,
			authorization_endpoint: `${TEST_ORIGIN}/auth/oauth/authorize`,
			token_endpoint: `${TEST_ORIGIN}/auth/oauth/token`,
			registration_endpoint: `${TEST_ORIGIN}/auth/oauth/register`,
			revocation_endpoint: `${TEST_ORIGIN}/auth/oauth/revoke`,
			scopes_supported: ['deargather:mcp'],
			code_challenge_methods_supported: ['S256']
		});
	});

	it('connects an app: register, consent on DearGather’s page, code, tokens', async () => {
		const { db, signIn, connect } = await oauthHarness();
		const host = await signIn('host@example.com');
		const { tokens, consent, consentUrl, redirectTo } = await connect(host);
		expect(consentUrl.pathname).toBe('/oauth/consent');
		expect(consent).toMatchObject({ name: 'Claude', redirectHost: 'claude.ai' });
		expect(redirectTo.searchParams.get('state')).toBe('xyz');
		expect(redirectTo.searchParams.get('iss')).toBe(TEST_ORIGIN);
		expect(tokens.status).toBe(200);
		expect(tokens.body).toMatchObject({ token_type: 'Bearer', expires_in: 3600, scope: 'deargather:mcp' });
		const info = await verifyMcpAccessToken(db, TEST_ORIGIN, tokens.body.access_token);
		expect(info).toMatchObject({ userId: host.userId, resource: `${TEST_ORIGIN}/mcp`, scopes: ['deargather:mcp'] });
		// A refresh token isn't an access token, and a token for this /mcp isn't for another server's.
		expect(await verifyMcpAccessToken(db, TEST_ORIGIN, tokens.body.refresh_token)).toBeNull();
		expect(await verifyMcpAccessToken(db, 'https://other.example', tokens.body.access_token)).toBeNull();
		expect(await listConnectedApps(db, host.userId, TEST_ORIGIN)).toMatchObject([{ name: 'Claude' }]);
	});

	it('sends a host who is not signed in to sign in, then back to the authorization request', async () => {
		const { register, authorize, authorizeQuery } = await oauthHarness();
		const { body: client } = await register();
		const res = await authorize(authorizeQuery(client.client_id, generatePkcePair().codeChallenge));
		expect(res.status).toBe(302);
		const login = new URL(res.headers.get('location')!, TEST_ORIGIN);
		expect(login.pathname).toBe('/login');
		expect(login.searchParams.get('next')).toMatch(/^\/auth\/oauth\/authorize\?/);
		// A request without resource returns to exactly what the app sent (no longer).
		const query = authorizeQuery(client.client_id, generatePkcePair().codeChallenge);
		query.delete('resource');
		const bare = await authorize(query);
		expect(new URL(bare.headers.get('location')!, TEST_ORIGIN).searchParams.get('next')).toBe(`/auth/oauth/authorize?${query}`);
	});

	it('treats a request without resource as one for this server’s /mcp (older MCP clients)', async () => {
		const { signIn, register, authorize, authorizeQuery } = await oauthHarness();
		const host = await signIn('host@example.com');
		const { body: client } = await register();
		const query = authorizeQuery(client.client_id, generatePkcePair().codeChallenge);
		query.delete('resource');
		const res = await authorize(query, host);
		expect(res.status).toBe(302);
		const consent = new URL(res.headers.get('location')!, TEST_ORIGIN);
		expect(consent.pathname).toBe('/oauth/consent');
		expect(consent.searchParams.get('resource')).toBe(`${TEST_ORIGIN}/mcp`);
	});

	it('refuses a replayed code, another app’s code, a wrong verifier and a different redirect', async () => {
		const { db, signIn, connect, register, token, authorize, authorizeQuery, router } = await oauthHarness();
		const host = await signIn('host@example.com');
		const { client, pkce, code, tokens } = await connect(host);
		const exchange = { grant_type: 'authorization_code', code, redirect_uri: TEST_REDIRECT, client_id: client.client_id, code_verifier: pkce.codeVerifier };
		expect((await token(exchange)).body.error).toBe('invalid_grant');
		// Replaying the code by the app it was issued to revokes the grant it produced.
		expect(await verifyMcpAccessToken(db, TEST_ORIGIN, tokens.body.access_token)).toBeNull();

		const other = (await register()).body;
		for (const change of [{ client_id: other.client_id }, { code_verifier: generatePkcePair().codeVerifier }, { redirect_uri: 'https://claude.ai/other' }]) {
			const fresh = generatePkcePair();
			const res = await authorize(authorizeQuery(client.client_id, fresh.codeChallenge), host);
			const consent = await consentInfo(router, TEST_ORIGIN, new URL(res.headers.get('location')!, TEST_ORIGIN).searchParams, host.cookie);
			if ('error' in consent) throw new Error(consent.error);
			const decided = await decide(router, TEST_ORIGIN, consent.params, 'approve', host);
			if ('error' in decided) throw new Error(decided.error);
			const freshCode = new URL(decided.redirectTo).searchParams.get('code')!;
			const result = await token({ ...exchange, code: freshCode, code_verifier: fresh.codeVerifier, ...change });
			expect(result.body.error, JSON.stringify(change)).toMatch(/^invalid_(grant|client)$/);
		}
	});

	it('rotates refresh tokens; presenting a rotated one revokes the grant', async () => {
		const { db, signIn, connect, token } = await oauthHarness();
		const host = await signIn('host@example.com');
		const { client, tokens } = await connect(host);
		const refreshed = await token({ grant_type: 'refresh_token', refresh_token: tokens.body.refresh_token, client_id: client.client_id });
		expect(refreshed.status).toBe(200);
		expect(refreshed.body.refresh_token).not.toBe(tokens.body.refresh_token);
		expect(await verifyMcpAccessToken(db, TEST_ORIGIN, refreshed.body.access_token)).not.toBeNull();
		const reused = await token({ grant_type: 'refresh_token', refresh_token: tokens.body.refresh_token, client_id: client.client_id });
		expect(reused.body.error).toBe('invalid_grant');
		expect(await verifyMcpAccessToken(db, TEST_ORIGIN, refreshed.body.access_token)).toBeNull();
		expect(await listConnectedApps(db, host.userId, TEST_ORIGIN)).toHaveLength(0);
	});

	it('of refreshes racing with one refresh token, at most one gets tokens', async () => {
		const { signIn, connect, token } = await oauthHarness();
		const host = await signIn('host@example.com');
		const { client, tokens } = await connect(host);
		const race = await Promise.all(
			Array.from({ length: 4 }, () => token({ grant_type: 'refresh_token', refresh_token: tokens.body.refresh_token, client_id: client.client_id }))
		);
		// A loser presenting the then-rotated token revokes the grant, which can also end the winner's.
		expect(race.filter((r) => r.status === 200).length).toBeLessThanOrEqual(1);
		for (const loser of race.filter((r) => r.status !== 200)) expect(loser.body.error).toBe('invalid_grant');
	});

	it('disconnecting an app (dashboard or revocation endpoint) revokes its tokens; only its host can', async () => {
		const { db, signIn, connect, token, call } = await oauthHarness();
		const host = await signIn('host@example.com');
		const other = await signIn('other@example.com');
		const first = await connect(host);
		const [app] = await listConnectedApps(db, host.userId, TEST_ORIGIN);
		expect(await disconnectApp(db, other.userId, app.id)).toBe(false);
		expect(await disconnectApp(db, host.userId, app.id)).toBe(true);
		expect(await verifyMcpAccessToken(db, TEST_ORIGIN, first.tokens.body.access_token)).toBeNull();
		expect((await token({ grant_type: 'refresh_token', refresh_token: first.tokens.body.refresh_token, client_id: first.client.client_id })).body.error).toBe(
			'invalid_grant'
		);

		const second = await connect(host);
		const res = await call('/auth/oauth/revoke', {
			method: 'POST',
			headers: { 'content-type': 'application/x-www-form-urlencoded' },
			body: new URLSearchParams({ token: second.tokens.body.refresh_token, client_id: second.client.client_id })
		});
		expect(res.status).toBe(200);
		expect(await listConnectedApps(db, host.userId, TEST_ORIGIN)).toHaveLength(0);
		expect(await verifyMcpAccessToken(db, TEST_ORIGIN, second.tokens.body.access_token)).toBeNull();
	});

	it('lists only apps whose tokens were issued, not ones staged by an exchange that never committed', async () => {
		const { d1, db, signIn, register, authorize, authorizeQuery, router } = await oauthHarness();
		const host = await signIn('host@example.com');
		const { body: client } = await register();
		const res = await authorize(authorizeQuery(client.client_id, generatePkcePair().codeChallenge), host);
		const consent = await consentInfo(router, TEST_ORIGIN, new URL(res.headers.get('location')!, TEST_ORIGIN).searchParams, host.cookie);
		if ('error' in consent) throw new Error(consent.error);
		await decide(router, TEST_ORIGIN, consent.params, 'approve', host);
		const code = (await d1.prepare('SELECT id, grant_id FROM authfn_oauth_provider_codes').first()) as { id: string; grant_id: string };
		const now = Date.now();
		await d1
			.prepare(
				`INSERT INTO authfn_oauth_provider_tokens (id, kind, token_hash, grant_id, client_id, user_id, resource, scopes, expires_at, source_id, issuing_claim_id, created_at)
				VALUES ('test-staged-token', 'refresh', 'test-staged-hash', ?, ?, ?, ?, '["deargather:mcp"]', ?, ?, 'test-unclaimed', ?)`
			)
			.bind(code.grant_id, client.client_id, host.userId, `${TEST_ORIGIN}/mcp`, now + 3600_000, code.id, now)
			.run();
		expect(await listConnectedApps(db, host.userId, TEST_ORIGIN)).toHaveLength(0);
	});

	it('lists an app once however many grants it holds; disconnecting it revokes them all, and a failed approval changes nothing', async () => {
		const { db, signIn, connect, register, authorize, authorizeQuery, router } = await oauthHarness();
		const host = await signIn('host@example.com');
		const { body: client } = await register();
		const first = await connect(host, { client });
		// A reconnect whose approval is refused (no CSRF token) leaves the working connection alone.
		const res = await authorize(authorizeQuery(client.client_id, generatePkcePair().codeChallenge), host);
		const consent = await consentInfo(router, TEST_ORIGIN, new URL(res.headers.get('location')!, TEST_ORIGIN).searchParams, host.cookie);
		if ('error' in consent) throw new Error(consent.error);
		expect(await decide(router, TEST_ORIGIN, consent.params, 'approve', { cookie: host.cookie, csrf: undefined })).toHaveProperty('error');
		expect(await verifyMcpAccessToken(db, TEST_ORIGIN, first.tokens.body.access_token)).not.toBeNull();

		const second = await connect(host, { client });
		const apps = await listConnectedApps(db, host.userId, TEST_ORIGIN);
		expect(apps).toHaveLength(1);
		expect(await disconnectApp(db, host.userId, apps[0].id)).toBe(true);
		for (const tokens of [first.tokens, second.tokens]) expect(await verifyMcpAccessToken(db, TEST_ORIGIN, tokens.body.access_token)).toBeNull();
	});

	it('denying sends the app access_denied and issues no code', async () => {
		const { db, signIn, register, authorize, authorizeQuery, router } = await oauthHarness();
		const host = await signIn('host@example.com');
		const { body: client } = await register();
		const res = await authorize(authorizeQuery(client.client_id, generatePkcePair().codeChallenge), host);
		const consent = await consentInfo(router, TEST_ORIGIN, new URL(res.headers.get('location')!, TEST_ORIGIN).searchParams, host.cookie);
		if ('error' in consent) throw new Error(consent.error);
		const decided = await decide(router, TEST_ORIGIN, consent.params, 'deny', host);
		if ('error' in decided) throw new Error(decided.error);
		const back = new URL(decided.redirectTo);
		expect(back.searchParams.get('error')).toBe('access_denied');
		expect(back.searchParams.get('code')).toBeNull();
		expect(await listConnectedApps(db, host.userId, TEST_ORIGIN)).toHaveLength(0);
	});

	it('refuses a decision without the host’s CSRF token', async () => {
		const { signIn, register, authorize, authorizeQuery, router } = await oauthHarness();
		const host = await signIn('host@example.com');
		const { body: client } = await register();
		const res = await authorize(authorizeQuery(client.client_id, generatePkcePair().codeChallenge), host);
		const consent = await consentInfo(router, TEST_ORIGIN, new URL(res.headers.get('location')!, TEST_ORIGIN).searchParams, host.cookie);
		if ('error' in consent) throw new Error(consent.error);
		expect(await decide(router, TEST_ORIGIN, consent.params, 'approve', { cookie: host.cookie, csrf: undefined })).toHaveProperty('error');
		expect(await decide(router, TEST_ORIGIN, consent.params, 'approve', { cookie: host.cookie, csrf: 'not-the-token' })).toHaveProperty('error');
	});

	it('never redirects to an unregistered redirect URI or for an unknown app (no open redirect)', async () => {
		const { signIn, register, authorize, authorizeQuery, router } = await oauthHarness();
		const host = await signIn('host@example.com');
		const { body: client } = await register();
		for (const query of [
			authorizeQuery(client.client_id, generatePkcePair().codeChallenge, 'https://evil.example/callback'),
			authorizeQuery('unknown-client', generatePkcePair().codeChallenge)
		]) {
			const res = await authorize(query, host);
			expect(res.status).toBe(400);
			expect(res.headers.get('location')).toBeNull();
			expect(await consentInfo(router, TEST_ORIGIN, query, host.cookie)).toHaveProperty('error');
		}
		// A registered app and redirect URI with an otherwise invalid request: the provider would send
		// it back to the app before anyone signs in; DearGather shows its own error page instead.
		const noPkceGet = authorizeQuery(client.client_id, generatePkcePair().codeChallenge);
		noPkceGet.delete('code_challenge');
		for (const [query, session] of [
			[noPkceGet, undefined],
			[noPkceGet, host],
			[authorizeQuery(client.client_id, generatePkcePair().codeChallenge, TEST_REDIRECT, { response_type: 'token' }), undefined],
			[authorizeQuery(client.client_id, generatePkcePair().codeChallenge, TEST_REDIRECT, { resource: 'https://other.example/mcp' }), undefined]
		] as const) {
			const res = await authorize(query, session);
			expect(res.status).toBe(400);
			expect(res.headers.get('location')).toBeNull();
			expect(await res.text()).toMatch(/Can't connect/);
		}
		// Not even to a callback on DearGather's own origin.
		const { body: local } = await register({ redirect_uris: [`${TEST_ORIGIN}/dashboard`] });
		const localQuery = authorizeQuery(local.client_id, generatePkcePair().codeChallenge, `${TEST_ORIGIN}/dashboard`);
		localQuery.delete('code_challenge');
		const localRes = await authorize(localQuery);
		expect(localRes.status).toBe(400);
		expect(localRes.headers.get('location')).toBeNull();
		// Nor to a callback registered at DearGather's own sign-in page.
		const { body: loginCb } = await register({ redirect_uris: [`${TEST_ORIGIN}/login`] });
		const loginQuery = authorizeQuery(loginCb.client_id, generatePkcePair().codeChallenge, `${TEST_ORIGIN}/login`);
		loginQuery.delete('code_challenge');
		const loginRes = await authorize(loginQuery);
		expect(loginRes.status).toBe(400);
		expect(loginRes.headers.get('location')).toBeNull();
		// The consent page won't show a request the provider rejects, even for a registered app.
		const noPkce = authorizeQuery(client.client_id, generatePkcePair().codeChallenge);
		noPkce.delete('code_challenge');
		expect(await consentInfo(router, TEST_ORIGIN, noPkce, host.cookie)).toHaveProperty('error');
	});

	describe('redirect policy', () => {
		it('opts in exactly loopback localhost and the native editor schemes DearGather supported before', () => {
			expect(REDIRECT_POLICY).toEqual({ allowLocalhostLoopback: true, allowedNativeSchemes: ['cursor', 'vscode', 'vscode-insiders', 'windsurf'] });
		});

		it('accepts loopback and the supported native callbacks', async () => {
			const { register } = await oauthHarness();
			for (const uri of [
				'http://localhost:51234/callback',
				'http://localhost/callback',
				'http://127.0.0.1:51234/callback',
				'cursor://anysphere.cursor-mcp/oauth/callback',
				'vscode://vscode.github-authentication/did-authenticate',
				'vscode-insiders://vscode.github-authentication/did-authenticate',
				'windsurf://codeium.windsurf/oauth/callback',
				TEST_REDIRECT
			]) {
				const reg = await register({ redirect_uris: [uri] });
				expect(reg.status, uri).toBe(201);
			}
		});

		it('rejects every other redirect', async () => {
			const { register } = await oauthHarness();
			for (const uri of [
				'http://example.com/callback',
				'http://localhost.evil.example/cb',
				'http://LOCALHOST:5000/cb',
				'http://user@localhost:5000/cb',
				'http://[::1]:5000/cb',
				'javascript:alert(1)',
				'data:text/html,hi',
				'file:///etc/passwd',
				'chrome-extension://abcdef/cb',
				'com.example.app:/oauth/callback',
				'myapp://callback',
				'cursor://user@anysphere.cursor-mcp/cb',
				'cursor://127.0.0.1/cb',
				'vscode://host:8080/cb',
				'https://claude.ai/cb#fragment'
			]) {
				const reg = await register({ redirect_uris: [uri] });
				expect(reg.status, uri).toBe(400);
				expect(reg.body.error, uri).toBe('invalid_redirect_uri');
			}
		});

		it('completes the flow back to a localhost and a native callback', async () => {
			const { db, signIn, connect } = await oauthHarness();
			const host = await signIn('host@example.com');
			for (const uri of ['http://localhost:51234/callback', 'cursor://anysphere.cursor-mcp/oauth/callback']) {
				const { tokens, redirectTo, consent } = await connect(host, { redirectUri: uri });
				expect(redirectTo.toString().startsWith(`${uri}?`), uri).toBe(true);
				expect(tokens.status, uri).toBe(200);
				expect(await verifyMcpAccessToken(db, TEST_ORIGIN, tokens.body.access_token)).not.toBeNull();
				expect(consent.redirectHost).toBe(new URL(uri).host);
			}
		});

		it('matches a localhost callback byte for byte (no other port)', async () => {
			const { signIn, register, authorize, authorizeQuery } = await oauthHarness();
			const host = await signIn('host@example.com');
			const { body: client } = await register({ redirect_uris: ['http://localhost:51234/callback'] });
			const res = await authorize(authorizeQuery(client.client_id, generatePkcePair().codeChallenge, 'http://localhost:9999/callback'), host);
			expect(res.status).toBe(400);
			expect(res.headers.get('location')).toBeNull();
		});
	});
});
