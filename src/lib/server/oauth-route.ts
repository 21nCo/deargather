import { json, type RequestEvent } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import { hit, ipBucket, limitKey } from './limits.ts';
import { LEGACY_OAUTH_PREFIX, OAUTH_BASE } from './oauth.ts';

/** App registrations per IP address per hour (registration needs no sign-in). */
const REGISTRATIONS_PER_HOUR = 20;
/** Token requests per IP address per hour. */
const TOKEN_REQUESTS_PER_HOUR = 300;

/** Per-IP limits on the OAuth endpoints, by endpoint name (DGR-6 moves them to the shared limiter). */
const LIMITS: Record<string, [string, number]> = {
	register: ['oauth-register', REGISTRATIONS_PER_HOUR],
	token: ['oauth-token', TOKEN_REQUESTS_PER_HOUR],
	revoke: ['oauth-token', TOKEN_REQUESTS_PER_HOUR]
};

/** The OAuth endpoint a path names (`/auth/oauth/token` or the older `/oauth/token`), if any. */
export function oauthEndpoint(pathname: string): string | undefined {
	for (const prefix of [`${OAUTH_BASE}/`, `${LEGACY_OAUTH_PREFIX}/`]) {
		if (pathname.startsWith(prefix)) return pathname.slice(prefix.length).replace(/\/+$/, '');
	}
	return undefined;
}

/** A 429 when this IP has used up its hourly limit for the endpoint; otherwise null (and counted). */
export async function oauthRateLimit(request: Request, endpoint: string): Promise<Response | null> {
	const limit = request.method === 'POST' ? LIMITS[endpoint] : undefined;
	if (!limit) return null;
	const allowed = (await hit(env.DB, await limitKey(limit[0], ipBucket(request.headers.get('cf-connecting-ip'))), limit[1], 3600)).allowed;
	if (allowed) return null;
	return json(
		{ error: 'slow_down', error_description: 'Too many requests. Try again later.' },
		{ status: 429, headers: { 'retry-after': '600', 'cache-control': 'no-store' } }
	);
}

/** Browser-based clients read the metadata and call the token endpoint from other origins. */
export function withCors(response: Response, endpoint: string | undefined): Response {
	if (endpoint === 'authorize') return response;
	const headers = new Headers(response.headers);
	headers.set('access-control-allow-origin', '*');
	return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

/** The largest OAuth request body passed on. */
const MAX_BODY_BYTES = 64 * 1024;

/** Hand a request to the provider at `pathname` (under the AuthFn router), keeping method, headers and body. */
async function forward(event: RequestEvent, pathname: string): Promise<Response> {
	const { request, url, locals } = event;
	const target = new URL(pathname + url.search, url.origin);
	const init: RequestInit = { method: request.method, headers: request.headers, redirect: 'manual' };
	if (request.method !== 'GET' && request.method !== 'HEAD') {
		// The provider takes at most 64 KB; refuse a larger declared body before reading it.
		if (Number(request.headers.get('content-length') ?? 0) > MAX_BODY_BYTES) return json({ error: 'invalid_request' }, { status: 413 });
		init.body = await request.arrayBuffer();
	}
	return locals.auth!.router.handle(new Request(target, init));
}

/**
 * The endpoints DearGather served before the provider (`/oauth/register`, `/oauth/authorize`,
 * `/oauth/token`, `/oauth/revoke`): apps that read the old metadata still find them, and the
 * provider answers them (a token issued before the move gets `invalid_grant` or 401).
 */
export async function serveLegacyOAuth(event: RequestEvent): Promise<Response> {
	if (!event.locals.auth) return json({ error: 'temporarily_unavailable' }, { status: 503 });
	const endpoint = oauthEndpoint(event.url.pathname);
	if (!endpoint || (!Object.hasOwn(LIMITS, endpoint) && endpoint !== 'authorize')) return json({ error: 'not_found' }, { status: 404 });
	const limited = await oauthRateLimit(event.request, endpoint);
	if (limited) return limited;
	return withCors(await forward(event, `${OAUTH_BASE}/${endpoint}`), endpoint);
}

/** RFC 8414 metadata at the issuer's well-known path, served by the provider. */
export async function serveAuthorizationServerMetadata(event: RequestEvent): Promise<Response> {
	if (!event.locals.auth) return json({ error: 'temporarily_unavailable' }, { status: 503 });
	return withCors(await forward(event, '/auth/.well-known/oauth-authorization-server'), 'metadata');
}
