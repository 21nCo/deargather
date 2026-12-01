/**
 * OAuth sign-in for MCP clients (claude.ai connectors, Claude Code, Cursor…). `@mcpfn/auth`
 * serves the protocol (metadata, dynamic registration, request validation, token endpoint);
 * this module supplies what it leaves to the host: the client registry, the consent step,
 * single-use codes and the tokens, which are authfn API keys tied to a grant.
 */
import {
	createMcpAuthorizationCompatibilityHandler,
	McpFnHostedAuthorizationError,
	normalizeMcpClientRegistration,
	validateMcpAuthorizationRequest,
	type McpFnHostedTokenSet,
	type McpFnNormalizedClientRegistration,
	type McpFnRedirectPolicy,
	type McpFnValidatedAuthorizationRequest
} from '@mcpfn/auth';
import { derivePkceS256Challenge } from '@superfunctions/oauth-core';
import { and, desc, eq, gt, lt, lte, sql } from 'drizzle-orm';
import type { Db } from './db/client.ts';
import { oauthClients, oauthCodes, oauthGrants, type OAuthGrantRow } from './db/app-schema.ts';
import { authenticateKey, issueKey, MCP_SCOPE, revokeKey } from './agent-tokens.ts';
import { sha256Hex } from './hash.ts';

export const ACCESS_TOKEN_SECONDS = 60 * 60;
export const REFRESH_TOKEN_SECONDS = 30 * 24 * 60 * 60;
const CODE_MS = 60 * 1000;
/** Most apps one host can have connected at a time. */
export const MAX_GRANTS = 20;

export const OAUTH_PREFIX = '/oauth';

export const REDIRECT_POLICY: McpFnRedirectPolicy = {
	// Claude Code and most MCP clients call back to http://localhost:<port>/callback (RFC 8252
	// prefers 127.0.0.1, which is always accepted). Like 127.0.0.1, the callback can only reach the
	// host's own machine, and the code is useless without the client's PKCE verifier.
	allowLocalhostLoopback: true,
	privateUseSchemePolicy: 'compatible',
	compatiblePrivateUseSchemes: ['cursor', 'vscode', 'vscode-insiders', 'windsurf']
};

export const isLoopbackOrigin = (origin: string) => /^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(origin);

/** The MCP endpoint tokens are issued for. */
export const mcpResource = (origin: string) => `${origin}/mcp`;

const invalidGrant = (message: string) => new McpFnHostedAuthorizationError('invalid_grant', message);

function randomSecret(bytes = 32): string {
	const b = crypto.getRandomValues(new Uint8Array(bytes));
	return btoa(String.fromCharCode(...b))
		.replaceAll('+', '-')
		.replaceAll('/', '_')
		.replace(/=+$/, '');
}

/** The app's display name from its registration (untrusted: shown with its redirect host). */
export function clientName(client: McpFnNormalizedClientRegistration): string {
	const name = typeof client.metadata.client_name === 'string' ? client.metadata.client_name.trim() : '';
	return (name || 'An AI app').slice(0, 60);
}

export async function resolveClient(db: Db, clientId: string): Promise<McpFnNormalizedClientRegistration | null> {
	if (!clientId || clientId.length > 64) return null;
	const row = await db.select().from(oauthClients).where(eq(oauthClients.id, clientId)).get();
	if (!row) return null;
	try {
		return normalizeMcpClientRegistration({ clientId: row.id, source: 'dynamic', metadata: row.metadata as never, redirectPolicy: REDIRECT_POLICY });
	} catch {
		return null;
	}
}

export interface ConsentRequest {
	client: McpFnNormalizedClientRegistration;
	request: McpFnValidatedAuthorizationRequest;
	name: string;
	/** Where the app will be sent back to (shown so the host can tell apps apart). */
	redirectHost: string;
}

/**
 * Validate an authorization request again on the consent page (it arrives there as the query
 * string the authorize endpoint already checked, but anyone can open that URL directly).
 */
export async function consentRequest(db: Db, origin: string, query: URLSearchParams): Promise<ConsentRequest | { error: string }> {
	const client = await resolveClient(db, query.get('client_id') ?? '');
	if (!client) return { error: 'This app isn’t registered. Start connecting again from the app.' };
	try {
		const url = new URL(`${origin}${OAUTH_PREFIX}/authorize?${query}`);
		const request = validateMcpAuthorizationRequest({
			url,
			client,
			redirectPolicy: REDIRECT_POLICY,
			allowedResources: [mcpResource(origin)],
			supportedScopes: [MCP_SCOPE]
		});
		if (!request.state) return { error: 'The sign-in request is incomplete. Start connecting again from the app.' };
		const redirect = new URL(request.redirectUri);
		return { client, request, name: clientName(client), redirectHost: redirect.host || redirect.protocol };
	} catch {
		return { error: 'The sign-in request isn’t valid. Start connecting again from the app.' };
	}
}

/** The redirect back to the app, with `params` added (a code or an error) and `state` / `iss`. */
export function appRedirect(origin: string, request: McpFnValidatedAuthorizationRequest, params: Record<string, string>): string {
	const url = new URL(request.redirectUri);
	for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
	if (request.state) url.searchParams.set('state', request.state);
	url.searchParams.set('iss', origin);
	return url.toString();
}

/** The host approved: a single-use code for the app to exchange. */
export async function issueCode(db: Db, ownerId: string, consent: ConsentRequest, now = new Date()): Promise<string> {
	const code = randomSecret();
	await db.delete(oauthCodes).where(lt(oauthCodes.expiresAt, now));
	await db.insert(oauthCodes).values({
		codeHash: await sha256Hex(code),
		clientId: consent.client.clientId,
		ownerId,
		redirectUri: consent.request.redirectUri,
		codeChallenge: consent.request.codeChallenge,
		clientName: consent.name,
		expiresAt: new Date(now.getTime() + CODE_MS)
	});
	return code;
}

async function issuePair(db: Db, ownerId: string, grantId: string, name: string, now: Date) {
	const access = await issueKey(db, ownerId, { name, kind: 'access', grantId, expiresAt: new Date(now.getTime() + ACCESS_TOKEN_SECONDS * 1000) }, now);
	const refresh = await issueKey(db, ownerId, { name, kind: 'refresh', grantId, expiresAt: new Date(now.getTime() + REFRESH_TOKEN_SECONDS * 1000) }, now);
	return { access, refresh };
}

function tokenSet(origin: string, pair: Awaited<ReturnType<typeof issuePair>>): McpFnHostedTokenSet {
	return {
		access_token: pair.access.secret,
		token_type: 'Bearer',
		expires_in: ACCESS_TOKEN_SECONDS,
		refresh_token: pair.refresh.secret,
		scope: MCP_SCOPE,
		resource: mcpResource(origin)
	};
}

/** Delete this grant's keys that are revoked or expired, so rotating tokens don't pile up. */
async function pruneKeys(db: Db, ownerId: string, grantId: string, now: Date, all = false) {
	await db.run(sql`DELETE FROM authfn_api_keys WHERE user_id = ${ownerId}
		AND json_extract(metadata, '$.grantId') = ${grantId}
		AND (${all ? 1 : 0} = 1 OR revoked_at IS NOT NULL OR expires_at <= ${now.getTime()})`);
}

export async function exchangeCode(
	db: Db,
	origin: string,
	input: { client: McpFnNormalizedClientRegistration; code: string; redirectUri: string; codeVerifier: string },
	now = new Date()
): Promise<McpFnHostedTokenSet> {
	if (input.code.length > 200) throw invalidGrant('The code is invalid.');
	// Deleting the code is what claims it, so it can be exchanged once even when requests race.
	const [row] = await db
		.delete(oauthCodes)
		.where(eq(oauthCodes.codeHash, await sha256Hex(input.code)))
		.returning();
	if (!row || row.expiresAt.getTime() <= now.getTime()) throw invalidGrant('The code is invalid or expired.');
	if (row.clientId !== input.client.clientId || row.redirectUri !== input.redirectUri) throw invalidGrant('The code was issued to another app.');
	if (derivePkceS256Challenge(input.codeVerifier) !== row.codeChallenge) throw invalidGrant('PKCE verification failed.');

	await pruneExpiredGrants(db, row.ownerId, now);
	const grantId = crypto.randomUUID();
	const pair = await issuePair(db, row.ownerId, grantId, row.clientName, now);
	// The count check is part of the insert, so apps connected at the same moment can't pass the cap.
	// A reconnect of the same app replaces its earlier grant, so it doesn't count against the cap.
	const inserted = await db.all<{ id: string }>(sql`
		INSERT INTO oauth_grants (id, owner_id, client_id, client_name, refresh_key_id, access_key_id, created_at, refreshed_at)
		SELECT ${grantId}, ${row.ownerId}, ${row.clientId}, ${row.clientName}, ${pair.refresh.id}, ${pair.access.id}, ${now.getTime()}, ${now.getTime()}
		WHERE (SELECT count(*) FROM oauth_grants WHERE owner_id = ${row.ownerId} AND client_id != ${row.clientId}) < ${MAX_GRANTS}
		RETURNING id`);
	if (!inserted.length) {
		await pruneKeys(db, row.ownerId, grantId, now, true);
		throw invalidGrant(`This account already has ${MAX_GRANTS} connected apps. Disconnect one in DearGather → AI agents.`);
	}
	// Remove only this app's grants inserted before this one. SQLite gives a new row a rowid above
	// every existing row, so of two reconnects (even in the same millisecond, or racing) the later
	// one removes the earlier and never the other way round: exactly one survives.
	const replaced = await db.all<{ id: string }>(sql`
		DELETE FROM oauth_grants WHERE owner_id = ${row.ownerId} AND client_id = ${row.clientId}
			AND rowid < (SELECT rowid FROM oauth_grants WHERE id = ${grantId})
		RETURNING id`);
	for (const g of replaced) await pruneKeys(db, row.ownerId, g.id, now, true);
	return tokenSet(origin, pair);
}

export async function refreshGrant(
	db: Db,
	origin: string,
	input: { client: McpFnNormalizedClientRegistration; refreshToken: string },
	now = new Date()
): Promise<McpFnHostedTokenSet> {
	const key = await authenticateKey(db, input.refreshToken, now);
	if (!key || key.kind !== 'refresh' || !key.grantId) throw invalidGrant('The refresh token is invalid or expired.');
	const grant = await db.select().from(oauthGrants).where(eq(oauthGrants.id, key.grantId)).get();
	if (!grant || grant.ownerId !== key.ownerId || grant.clientId !== input.client.clientId || grant.refreshKeyId !== key.keyId) {
		throw invalidGrant('The refresh token is invalid or expired.');
	}
	const pair = await issuePair(db, grant.ownerId, grant.id, grant.clientName, now);
	// Swap only if this refresh token is still the current one: of two refreshes racing with the
	// same token, one wins and the other's new keys are discarded. A disconnected grant has no row.
	const swapped = await db
		.update(oauthGrants)
		.set({ refreshKeyId: pair.refresh.id, accessKeyId: pair.access.id, refreshedAt: now })
		.where(and(eq(oauthGrants.id, grant.id), eq(oauthGrants.refreshKeyId, key.keyId)))
		.returning({ id: oauthGrants.id });
	if (!swapped.length) {
		await revokeKey(db, grant.ownerId, pair.access.id);
		await revokeKey(db, grant.ownerId, pair.refresh.id);
		throw invalidGrant('The refresh token is invalid or expired.');
	}
	await revokeKey(db, grant.ownerId, key.keyId);
	await revokeKey(db, grant.ownerId, grant.accessKeyId);
	await pruneKeys(db, grant.ownerId, grant.id, now);
	return tokenSet(origin, pair);
}

/** RFC 7009: revoking a refresh token disconnects the app; an access token is revoked alone. */
export async function revokeToken(db: Db, input: { client: McpFnNormalizedClientRegistration; token: string }, now = new Date()) {
	const key = await authenticateKey(db, input.token, now);
	if (!key?.grantId || key.kind === 'token') return;
	const grant = await db.select().from(oauthGrants).where(eq(oauthGrants.id, key.grantId)).get();
	if (!grant || grant.clientId !== input.client.clientId) return;
	if (key.kind === 'refresh') await disconnectGrant(db, grant.ownerId, grant.id, now);
	else await revokeKey(db, grant.ownerId, key.keyId);
}

/** Disconnect an app: remove the grant and its tokens. False when it isn't this host's. */
export async function disconnectGrant(db: Db, ownerId: string, grantId: string, now = new Date()): Promise<boolean> {
	const removed = await db
		.delete(oauthGrants)
		.where(and(eq(oauthGrants.id, grantId), eq(oauthGrants.ownerId, ownerId)))
		.returning({ id: oauthGrants.id });
	if (!removed.length) return false;
	await pruneKeys(db, ownerId, grantId, now, true);
	return true;
}

/** A grant is dead once its last refresh token has expired: the app can't get tokens any more. */
const liveSince = (now: Date) => new Date(now.getTime() - REFRESH_TOKEN_SECONDS * 1000);

/** Remove the host's dead grants (and their keys), so they don't count against the cap. */
async function pruneExpiredGrants(db: Db, ownerId: string, now: Date) {
	const dead = await db
		.delete(oauthGrants)
		.where(and(eq(oauthGrants.ownerId, ownerId), lte(oauthGrants.refreshedAt, liveSince(now))))
		.returning({ id: oauthGrants.id });
	for (const g of dead) await pruneKeys(db, ownerId, g.id, now, true);
}

/** The host's connected apps (live grants), newest first. */
export function listGrants(db: Db, ownerId: string, now = new Date()): Promise<OAuthGrantRow[]> {
	return db
		.select()
		.from(oauthGrants)
		.where(and(eq(oauthGrants.ownerId, ownerId), gt(oauthGrants.refreshedAt, liveSince(now))))
		.orderBy(desc(oauthGrants.createdAt))
		.all();
}

/** The OAuth endpoints (`/.well-known/oauth-authorization-server` and `/oauth/*`). */
export function authorizationHandler(db: Db, origin: string): (request: Request) => Promise<Response> {
	return createMcpAuthorizationCompatibilityHandler({
		issuer: origin,
		allowInsecureLoopbackIssuer: isLoopbackOrigin(origin),
		endpointPrefix: OAUTH_PREFIX,
		supportedScopes: [MCP_SCOPE],
		allowedResources: [mcpResource(origin)],
		// Older clients don't send `resource`; tokens are only ever for this server's /mcp.
		capabilities: { tokenEndpointAuthMethods: ['none'], requireResource: false },
		redirectPolicy: REDIRECT_POLICY,
		clients: {
			resolve: (clientId) => resolveClient(db, clientId),
			async register(metadata) {
				const id = crypto.randomUUID();
				const client = normalizeMcpClientRegistration({ clientId: id, source: 'dynamic', metadata, redirectPolicy: REDIRECT_POLICY });
				await db.insert(oauthClients).values({ id, metadata: client.metadata as Record<string, unknown>, createdAt: new Date() });
				return client;
			}
		},
		// Signed-in hosts approve on the consent page, which validates the request again.
		authorize: (request) =>
			new Response(null, { status: 302, headers: { location: `${origin}${OAUTH_PREFIX}/consent?${request.raw}`, 'cache-control': 'no-store' } }),
		tokenAuthority: {
			exchangeAuthorizationCode: (input) => exchangeCode(db, origin, input),
			refreshToken: (input) => refreshGrant(db, origin, input),
			revokeToken: (input) => revokeToken(db, input)
		}
	});
}

const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/**
 * The authorization endpoint. Requests are validated here and on the consent page; an invalid one
 * gets an error page, never a redirect: apps register their own redirect URIs without signing in,
 * so redirecting errors there would make DearGather an open redirector.
 */
export async function authorizeEndpoint(db: Db, origin: string, url: URL): Promise<Response> {
	const consent = await consentRequest(db, origin, url.searchParams);
	if ('error' in consent) {
		const html = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Can't connect · DearGather</title><body style="font-family:system-ui,sans-serif;max-width:32rem;margin:4rem auto;padding:0 1rem;line-height:1.5"><h1 style="font-weight:500">Can't connect</h1><p>${escapeHtml(consent.error)}</p></body>`;
		return new Response(html, { status: 400, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-frame-options': 'DENY' } });
	}
	return new Response(null, { status: 302, headers: { location: `${origin}${OAUTH_PREFIX}/consent?${url.searchParams}`, 'cache-control': 'no-store' } });
}
