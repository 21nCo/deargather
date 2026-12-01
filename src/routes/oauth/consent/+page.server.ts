import { env } from 'cloudflare:workers';
import { requireHost } from '#lib/server/guard.ts';
import { consentRequest } from '#lib/server/oauth.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	const host = await requireHost(event);
	event.setHeaders({ 'cache-control': 'private, no-store', 'x-frame-options': 'DENY', 'content-security-policy': "frame-ancestors 'none'" });
	const consent = await consentRequest(host.db, env.PUBLIC_ORIGIN || event.url.origin, event.url.searchParams);
	if ('error' in consent) return { error: consent.error, query: '' };
	return { name: consent.name, redirectHost: consent.redirectHost, email: host.email, query: event.url.searchParams.toString() };
};
