// Test-only helper (imported by *.test.ts files only).
import { generatePkcePair } from '@superfunctions/oauth-core';
import { drizzleAdapter } from '@superfunctions/db/adapters/drizzle';
import { authApp } from './auth-app.ts';
import { getDb, type Db } from './db/client.ts';
import { authorizeEndpoint, consentInfo, decide, oauthProviderRuntime } from './oauth.ts';
import { migratedD1 } from './test-d1.ts';

export const TEST_ORIGIN = 'https://deargather.test';
export const TEST_REDIRECT = 'https://claude.ai/api/mcp/auth_callback';

export interface Session {
	userId: string;
	cookie: string;
	csrf: string;
	db: Db;
}

type Json = Record<string, string>;

/**
 * DearGather's AuthFn server with the MCP OAuth provider over an in-memory D1, plus what an MCP
 * client and a signed-in host do with it: register, authorize, consent, exchange, refresh, revoke.
 */
export async function oauthHarness(options: { d1?: D1Database; origin?: string } = {}) {
	const origin = options.origin ?? TEST_ORIGIN;
	const d1 = options.d1 ?? (await migratedD1());
	const db: Db = getDb(d1);
	const codes = new Map<string, string>();
	const server = authApp.createServer({
		database: drizzleAdapter({ db, dialect: 'sqlite' }),
		environment: {
			resolve: (request) => {
				const o = new URL(request.url).origin;
				return { issuer: o, baseUrl: o, cookie: { secure: o.startsWith('https://') } };
			}
		},
		// As in ./auth.ts, challenges carry only DearGather's own metadata.
		hooks: { beforeChallengeSend: (_ctx, input) => ({ ...input, metadata: { next: '' } }) },
		pluginRuntime: {
			oauthProvider: oauthProviderRuntime(origin),
			emailOtp: {
				delivery: {
					async send({ email, code }) {
						codes.set(email, code);
						return { sent: true };
					}
				}
			}
		}
	});
	const router = server.router;
	const call = (path: string, init?: RequestInit) => router.handle(new Request(`${origin}${path}`, init));

	/** Sign a host in with an emailed code; returns their session cookies. */
	async function signIn(email: string): Promise<Session> {
		const post = (path: string, body: unknown) =>
			call(path, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json', origin }, body: JSON.stringify(body) });
		const sent = await post('/auth/otp/send', { email, purpose: 'sign-up' });
		if (!sent.ok) throw new Error(`send failed: ${sent.status} ${await sent.text()}`);
		const verified = await post('/auth/otp/verify', { email, code: codes.get(email), purpose: 'sign-up' });
		if (!verified.ok) throw new Error(`verify failed: ${verified.status} ${await verified.text()}`);
		const cookies = verified.headers.getSetCookie().map((c) => c.split(';', 1)[0]);
		const csrf = cookies.find((c) => c.startsWith('dg.csrf='))?.slice('dg.csrf='.length) ?? '';
		const body = (await verified.json()) as { data?: { session?: { actorId?: string } } };
		const userId = body.data?.session?.actorId ?? '';
		return { userId, cookie: cookies.join('; '), csrf, db };
	}

	async function register(metadata: Record<string, unknown> = {}) {
		const res = await call('/auth/oauth/register', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ client_name: 'Claude', redirect_uris: [TEST_REDIRECT], token_endpoint_auth_method: 'none', ...metadata })
		});
		return { status: res.status, body: (await res.json()) as Json };
	}

	async function token(params: Json, path = '/auth/oauth/token') {
		const res = await call(path, {
			method: 'POST',
			headers: { 'content-type': 'application/x-www-form-urlencoded' },
			body: new URLSearchParams(params)
		});
		return { status: res.status, body: (await res.json()) as Json };
	}

	function authorizeQuery(clientId: string, challenge: string, redirectUri = TEST_REDIRECT, extra: Json = {}) {
		return new URLSearchParams({
			response_type: 'code',
			client_id: clientId,
			redirect_uri: redirectUri,
			code_challenge: challenge,
			code_challenge_method: 'S256',
			state: 'xyz',
			scope: 'deargather:mcp',
			resource: `${origin}/mcp`,
			...extra
		});
	}

	/** DearGather's authorize endpoint (the provider's, see authorizeEndpoint), as the host's browser opens it. */
	const authorize = (query: URLSearchParams, session?: Session) =>
		authorizeEndpoint(router, new Request(`${origin}/auth/oauth/authorize?${query}`, { headers: session ? { cookie: session.cookie } : {} }), origin);

	/**
	 * What a client and host do to connect: register (unless `client` is given), authorize, approve
	 * on DearGather's consent page and exchange the code.
	 */
	async function connect(session: Session, options: { client?: Json; redirectUri?: string } = {}) {
		const redirectUri = options.redirectUri ?? TEST_REDIRECT;
		const client = options.client ?? (await register({ redirect_uris: [redirectUri] })).body;
		const pkce = generatePkcePair();
		const res = await authorize(authorizeQuery(client.client_id, pkce.codeChallenge, redirectUri), session);
		if (res.status !== 302) throw new Error(`authorize: ${res.status} ${await res.text()}`);
		const consentUrl = new URL(res.headers.get('location')!, origin);
		const consent = await consentInfo(router, origin, consentUrl.searchParams, session.cookie);
		if ('error' in consent) throw new Error(consent.error);
		const decided = await decide(router, origin, consent.params, 'approve', session);
		if ('error' in decided) throw new Error(decided.error);
		const back = new URL(decided.redirectTo);
		const code = back.searchParams.get('code')!;
		const tokens = await token({
			grant_type: 'authorization_code',
			code,
			redirect_uri: redirectUri,
			client_id: client.client_id,
			code_verifier: pkce.codeVerifier,
			resource: `${origin}/mcp`
		});
		return { client, pkce, code, consent, consentUrl, redirectTo: back, tokens };
	}

	return { origin, d1, db, server, router, call, signIn, register, token, authorize, authorizeQuery, connect };
}
