import { error } from '@sveltejs/kit';
import { requireHost } from '#lib/server/guard.ts';
import { consentInfo } from '#lib/server/oauth.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	if (!event.locals.auth) error(503, 'Sign-in is unavailable');
	const host = await requireHost(event);
	event.setHeaders({ 'cache-control': 'private, no-store', 'x-frame-options': 'DENY', 'content-security-policy': "frame-ancestors 'none'" });
	// The provider checks the request again (client, redirect URI, PKCE, resource, scope).
	const consent = await consentInfo(event.locals.auth.router, event.url.origin, event.url.searchParams, event.request.headers.get('cookie'));
	if ('error' in consent) return { error: consent.error, query: '' };
	return { name: consent.name, redirectHost: consent.redirectHost, email: host.email, query: new URLSearchParams(consent.params).toString() };
};
