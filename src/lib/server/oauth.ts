/**
 * OAuth sign-in for MCP clients (claude.ai connectors, Claude Code, Cursor…), served by
 * `@authfn/oauth-provider` inside DearGather's AuthFn server (`/auth/oauth/*`): registration,
 * PKCE authorization, tokens, refresh, revocation and the RFC 8414 metadata. This module holds
 * what stays DearGather's: which redirects apps may register, the MCP resource and its scope,
 * the consent page wiring and the host's list of connected apps.
 */
import {
	revokeOAuthGrant,
	verifyOAuthAccessToken,
	type OAuthAccessTokenInfo,
	type OAuthDynamicRedirectPolicy,
	type OAuthProviderPluginRuntimeConfig,
	type OAuthStore
} from '@authfn/oauth-provider';
import { drizzleAdapter } from '@superfunctions/db/adapters/drizzle';
import { and, desc, eq, gt, isNull } from 'drizzle-orm';
import { authApp } from './auth-app.ts';
import type { Db } from './db/client.ts';
import { oauth_provider_clients, oauth_provider_grants, oauth_provider_tokens } from './db/generated/authfn-schema.ts';
import { MCP_SCOPE } from './agent-tokens.ts';

/** Where AuthFn serves the provider's endpoints. */
export const OAUTH_BASE = '/auth/oauth';
/** The endpoints DearGather served before the provider; still answered, by the provider. */
export const LEGACY_OAUTH_PREFIX = '/oauth';

/**
 * Redirect URIs that dynamic registration accepts beyond the provider's default of `https` and
 * `http://127.0.0.1[:port]`: exactly the callbacks DearGather accepted before the provider.
 * - `http://localhost[:port]/…`: Claude Code and most local MCP clients. Like 127.0.0.1 it can
 *   only reach the host's own machine, and a code is useless without the client's PKCE verifier.
 * - The native schemes of the desktop editors that connect to MCP servers.
 */
export const REDIRECT_POLICY: OAuthDynamicRedirectPolicy = {
	allowLocalhostLoopback: true,
	allowedNativeSchemes: ['cursor', 'vscode', 'vscode-insiders', 'windsurf']
};

/** Registrations per IP address per hour; the same limit is applied in front (oauth-route.ts). */
const REGISTRATIONS_PER_IP_PER_HOUR = 20;
/** Registrations across all callers per hour, so a spread-out flood can't block new apps for long. */
const REGISTRATIONS_PER_HOUR = 1000;

export const isLoopbackOrigin = (origin: string) => /^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(origin);

/** The MCP endpoint tokens are issued for (their RFC 8707 audience). */
export const mcpResource = (origin: string) => `${origin}/mcp`;

const stores = new WeakMap<Db, OAuthStore>();

/** The provider's tables, through the same adapter and namespace as the AuthFn server. */
export function oauthStore(db: Db): OAuthStore {
	let store = stores.get(db);
	if (!store) {
		store = { database: drizzleAdapter({ db, dialect: 'sqlite' }), namespace: authApp.config.namespace };
		stores.set(db, store);
	}
	return store;
}

/** An access token the provider issued for this server's /mcp, or null. */
export function verifyMcpAccessToken(db: Db, origin: string, token: string): Promise<OAuthAccessTokenInfo | null> {
	return verifyOAuthAccessToken(oauthStore(db), token, { resource: mcpResource(origin) });
}

/** The app's display name from its registration (untrusted: shown with its redirect host). */
export function displayName(name: string | null | undefined, clientId?: string): string {
	const clean = (name ?? '').trim();
	return (clean && clean !== clientId ? clean : 'An AI app').slice(0, 60);
}

/** A registered app's display name. */
export async function clientName(db: Db, clientId: string): Promise<string> {
	const row = await db.select({ name: oauth_provider_clients.name }).from(oauth_provider_clients).where(eq(oauth_provider_clients.id, clientId)).get();
	return displayName(row?.name, clientId);
}

/**
 * Marks the consent page's own server-side check of an authorization request (see consentInfo),
 * so the provider's consent step answers it with the request's details instead of a redirect.
 * Random per isolate: nothing outside this process can set it.
 */
const PROBE_HEADER = 'x-deargather-consent-probe';
const PROBE = crypto.randomUUID();

export interface ConsentInfo {
	clientId: string;
	name: string;
	/** Where the app will be sent back to (shown so the host can tell apps apart). */
	redirectHost: string;
	/** The validated authorization request, posted back with the decision. */
	params: Record<string, string>;
}

/** The provider's runtime configuration for this deployment. */
export function oauthProviderRuntime(origin: string): OAuthProviderPluginRuntimeConfig {
	return {
		clients: [],
		resources: [{ resource: mcpResource(origin), scopes: [MCP_SCOPE] }],
		registration: {
			dynamic: true,
			redirectPolicy: REDIRECT_POLICY,
			rateLimit: { perIp: REGISTRATIONS_PER_IP_PER_HOUR, global: REGISTRATIONS_PER_HOUR, windowSeconds: 3600 },
			// Every request reaches the worker through Cloudflare, which sets this header.
			resolveClientIp: (request) => request.headers.get('cf-connecting-ip')
		},
		loginRequired: ({ returnTo }) => {
			const url = new URL(returnTo);
			return redirect(`/login?next=${encodeURIComponent(url.pathname + url.search)}`);
		},
		consent: (input) => {
			if (input.request.headers.get(PROBE_HEADER) === PROBE) {
				const redirect = new URL(input.params.redirect_uri);
				const info: ConsentInfo = {
					clientId: input.client.clientId,
					name: displayName(input.client.name, input.client.clientId),
					redirectHost: redirect.host || redirect.protocol,
					params: { ...input.params }
				};
				return Response.json(info, { headers: { 'cache-control': 'no-store' } });
			}
			// DearGather's own consent page, which checks the request with the provider again.
			return redirect(`/oauth/consent?${new URLSearchParams(input.params as unknown as Record<string, string>)}`);
		}
	};
}

const redirect = (location: string) => new Response(null, { status: 302, headers: { location, 'cache-control': 'no-store' } });

/** AuthFn's CSRF cookie (cookie prefix `dg`, src/lib/server/auth-app.ts), sent back as `x-authfn-csrf`. */
export const CSRF_COOKIE = 'dg.csrf';

interface AuthRouter {
	handle(request: Request): Promise<Response>;
}

/**
 * Check an authorization request with the provider for the consent page, as the signed-in host
 * (`cookie`): the query arrives there from the provider's authorize endpoint, but anyone can open
 * that URL directly.
 */
export async function consentInfo(router: AuthRouter, origin: string, query: URLSearchParams, cookie: string | null): Promise<ConsentInfo | { error: string }> {
	const headers = new Headers({ accept: 'application/json', [PROBE_HEADER]: PROBE });
	if (cookie) headers.set('cookie', cookie);
	const response = await router.handle(new Request(`${origin}${OAUTH_BASE}/authorize?${query}`, { headers, redirect: 'manual' }));
	if (response.status === 200) {
		const info = (await response.json().catch(() => null)) as ConsentInfo | null;
		if (info?.params?.client_id) return info;
	}
	const body = (await response.json().catch(() => null)) as { error?: string } | null;
	if (body?.error === 'invalid_request' && response.status === 400) {
		return { error: 'This app isn’t registered, or the sign-in request isn’t valid. Start connecting again from the app.' };
	}
	return { error: 'The sign-in request isn’t valid. Start connecting again from the app.' };
}

/**
 * Record the host's decision with the provider. Returns where to send the browser: back to the
 * app with a code (or `access_denied`), or an error for DearGather to show.
 */
export async function decide(
	router: AuthRouter,
	origin: string,
	params: Record<string, string>,
	decision: 'approve' | 'deny',
	session: { cookie: string | null; csrf: string | undefined }
): Promise<{ redirectTo: string } | { error: string }> {
	const headers = new Headers({ 'content-type': 'application/json', accept: 'application/json', origin });
	if (session.cookie) headers.set('cookie', session.cookie);
	if (session.csrf) headers.set('x-authfn-csrf', session.csrf);
	const response = await router.handle(
		new Request(`${origin}${OAUTH_BASE}/authorize`, { method: 'POST', headers, body: JSON.stringify({ ...params, decision }) })
	);
	const body = (await response.json().catch(() => null)) as { data?: { redirectTo?: unknown } } | null;
	const redirectTo = body?.data?.redirectTo;
	if (response.ok && typeof redirectTo === 'string') return { redirectTo };
	return { error: 'The sign-in request isn’t valid any more. Start connecting again from the app.' };
}

export interface ConnectedApp {
	/** One of the app's grants; disconnecting it disconnects the app (all of its grants). */
	id: string;
	clientId: string;
	name: string;
	createdAt: Date;
	refreshedAt: Date;
}

/**
 * The host's connected apps: one entry per app with a live grant that still holds a refresh
 * token it can use, newest first.
 */
export async function listConnectedApps(db: Db, ownerId: string, origin: string, now = new Date()): Promise<ConnectedApp[]> {
	const rows = await db
		.select({
			id: oauth_provider_grants.id,
			clientId: oauth_provider_grants.clientId,
			name: oauth_provider_clients.name,
			createdAt: oauth_provider_grants.createdAt,
			refreshedAt: oauth_provider_tokens.createdAt
		})
		.from(oauth_provider_grants)
		.innerJoin(
			oauth_provider_tokens,
			and(
				eq(oauth_provider_tokens.grantId, oauth_provider_grants.id),
				eq(oauth_provider_tokens.kind, 'refresh'),
				isNull(oauth_provider_tokens.revokedAt),
				isNull(oauth_provider_tokens.rotatedAt),
				gt(oauth_provider_tokens.expiresAt, now)
			)
		)
		.leftJoin(oauth_provider_clients, eq(oauth_provider_clients.id, oauth_provider_grants.clientId))
		.where(
			and(
				eq(oauth_provider_grants.userId, ownerId),
				eq(oauth_provider_grants.resource, mcpResource(origin)),
				isNull(oauth_provider_grants.revokedAt)
			)
		)
		.orderBy(desc(oauth_provider_tokens.createdAt))
		.all();
	const apps = new Map<string, ConnectedApp>();
	for (const row of rows) {
		const existing = apps.get(row.clientId);
		if (!existing) {
			apps.set(row.clientId, { id: row.id, clientId: row.clientId, name: displayName(row.name, row.clientId), createdAt: row.createdAt, refreshedAt: row.refreshedAt });
		} else if (row.createdAt < existing.createdAt) {
			existing.createdAt = row.createdAt;
		}
	}
	return [...apps.values()].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
}

/** Disconnect an app (every grant the host gave it) by one of its grants. False when it isn't this host's. */
export function disconnectApp(db: Db, ownerId: string, grantId: string): Promise<boolean> {
	return revokeOAuthGrant(oauthStore(db), grantId, { userId: ownerId });
}
