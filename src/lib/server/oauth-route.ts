import { json, type RequestEvent } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import { hit, ipBucket, limitKey } from './limits.ts';
import { authorizeEndpoint, LEGACY_OAUTH_PREFIX, OAUTH_BASE } from './oauth.ts';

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
	const limit = request.method === 'POST' && Object.hasOwn(LIMITS, endpoint) ? LIMITS[endpoint] : undefined;
	if (!limit) return null;
	const allowed = (await hit(env.DB, await limitKey(limit[0], ipBucket(request.headers.get('cf-connecting-ip'))), limit[1], 3600)).allowed;
	if (allowed) return null;
	// Readable by browser-based clients on other origins, Retry-After included.
	return json(
		{ error: 'slow_down', error_description: 'Too many requests. Try again later.' },
		{
			status: 429,
			headers: { 'retry-after': '600', 'cache-control': 'no-store', 'access-control-allow-origin': '*', 'access-control-expose-headers': 'retry-after' }
		}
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
/** How long an OAuth request body may take to arrive. */
const BODY_DEADLINE_MS = 5000;

/** Hand a request to the provider at `pathname` (under the AuthFn router), keeping method, headers and body. */
async function forward(event: RequestEvent, pathname: string): Promise<Response> {
	const { request, url, locals } = event;
	const target = new URL(pathname + url.search, url.origin);
	const init: RequestInit = { method: request.method, headers: request.headers, redirect: 'manual' };
	if (request.method !== 'GET' && request.method !== 'HEAD') {
		// The provider takes at most 64 KB, arriving within 5 seconds; it can't time a body read here,
		// so the same limits apply while reading it.
		const body = await readLimited(request, MAX_BODY_BYTES, BODY_DEADLINE_MS);
		if (body === 'too-large') return json({ error: 'invalid_request', error_description: 'The request body is too large.' }, { status: 413 });
		if (body === 'too-slow') return json({ error: 'invalid_request', error_description: 'The request body took too long to arrive.' }, { status: 408 });
		init.body = body;
	}
	return locals.auth!.router.handle(new Request(target, init));
}

/** A body up to `max` bytes that arrives within `deadlineMs`; stops as soon as it's larger or late. */
async function readLimited(request: Request, max: number, deadlineMs: number): Promise<Uint8Array<ArrayBuffer> | 'too-large' | 'too-slow'> {
	if (Number(request.headers.get('content-length') ?? 0) > max) return 'too-large';
	if (!request.body) return new Uint8Array();
	const reader = request.body.getReader();
	const chunks: Uint8Array[] = [];
	let total = 0;
	let timer: ReturnType<typeof setTimeout> | undefined;
	const late = new Promise<'late'>((resolve) => (timer = setTimeout(() => resolve('late'), deadlineMs)));
	try {
		for (;;) {
			const next = await Promise.race([reader.read(), late]);
			if (next === 'late') {
				// Not awaited: cancelling may wait on the source, and the answer shouldn't.
				void reader.cancel().catch(() => undefined);
				return 'too-slow';
			}
			if (next.done) break;
			total += next.value.byteLength;
			if (total > max) {
				// Not awaited: cancelling may wait on the source, and the answer shouldn't.
				void reader.cancel().catch(() => undefined);
				return 'too-large';
			}
			chunks.push(next.value);
		}
	} finally {
		clearTimeout(timer);
	}
	const out = new Uint8Array(total);
	let offset = 0;
	for (const c of chunks) {
		out.set(c, offset);
		offset += c.byteLength;
	}
	return out;
}

/** GET authorize, on either path (see authorizeEndpoint). */
export function serveAuthorize(event: RequestEvent): Promise<Response> {
	return authorizeEndpoint(event.locals.auth!.router, event.request, env.PUBLIC_ORIGIN || event.url.origin);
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
	if (endpoint === 'authorize' && event.request.method === 'GET') return serveAuthorize(event);
	return serveOAuthEndpoint(event, endpoint);
}

/**
 * Any other OAuth endpoint, on either path: DearGather's per-IP limit, then the provider at
 * `/auth/oauth/<endpoint>` with the body read up to 64 KB.
 */
export async function serveOAuthEndpoint(event: RequestEvent, endpoint: string): Promise<Response> {
	const limited = await oauthRateLimit(event.request, endpoint);
	if (limited) return limited;
	return withCors(await forward(event, `${OAUTH_BASE}/${endpoint}`), endpoint);
}

/** RFC 8414 metadata at the issuer's well-known path, served by the provider. */
export async function serveAuthorizationServerMetadata(event: RequestEvent): Promise<Response> {
	if (!event.locals.auth) return json({ error: 'temporarily_unavailable' }, { status: 503 });
	return withCors(await forward(event, '/auth/.well-known/oauth-authorization-server'), 'metadata');
}
