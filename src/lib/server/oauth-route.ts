import { json, type RequestEvent } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import { hit, ipBucket, limitKey } from './limits.ts';
import { authorizationHandler, authorizeEndpoint, OAUTH_PREFIX } from './oauth.ts';

/** App registrations per IP address per hour (registration needs no sign-in). */
const REGISTRATIONS_PER_HOUR = 20;
/** Token requests per IP address per hour. */
const TOKEN_REQUESTS_PER_HOUR = 300;

const LIMITS: Record<string, [string, number]> = {
	'/oauth/register': ['oauth-register', REGISTRATIONS_PER_HOUR],
	'/oauth/token': ['oauth-token', TOKEN_REQUESTS_PER_HOUR],
	'/oauth/revoke': ['oauth-token', TOKEN_REQUESTS_PER_HOUR]
};

export async function serveOAuth(event: RequestEvent): Promise<Response> {
	const { request, url, locals } = event;
	if (!locals.db) return json({ error: 'temporarily_unavailable' }, { status: 503 });
	const limit = request.method === 'POST' ? LIMITS[url.pathname] : undefined;
	if (limit) {
		const allowed = (await hit(env.DB, await limitKey(limit[0], ipBucket(request.headers.get('cf-connecting-ip'))), limit[1], 3600)).allowed;
		if (!allowed) {
			return json(
				{ error: 'slow_down', error_description: 'Too many requests. Try again later.' },
				{ status: 429, headers: { 'retry-after': '600', 'cache-control': 'no-store' } }
			);
		}
	}
	const origin = env.PUBLIC_ORIGIN || url.origin;
	if (request.method === 'GET' && url.pathname === `${OAUTH_PREFIX}/authorize`) return authorizeEndpoint(locals.db, origin, url);
	const response = await authorizationHandler(locals.db, origin)(request);
	// Browser-based clients read the metadata and call the token endpoint from other origins.
	const headers = new Headers(response.headers);
	if (url.pathname !== '/oauth/authorize') headers.set('access-control-allow-origin', '*');
	return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}
