import { error, type RequestHandler } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import { requireHost } from '#lib/server/guard.ts';
import { appRedirect, consentRequest, issueCode } from '#lib/server/oauth.ts';

/**
 * The host's answer on the consent page. A plain endpoint rather than a form action, because the
 * answer is a redirect to the app (another site), which form actions don't allow.
 */
export const POST: RequestHandler = async (event) => {
	// Only the consent page itself may submit (SvelteKit also checks the origin of form posts).
	if (event.request.headers.get('origin') !== event.url.origin) error(403, 'Cross-site request');
	const host = await requireHost(event);
	const form = await event.request.formData();
	const origin = env.PUBLIC_ORIGIN || event.url.origin;
	const consent = await consentRequest(host.db, origin, new URLSearchParams(String(form.get('query') ?? '')));
	if ('error' in consent) error(400, consent.error);
	const params: Record<string, string> = form.get('decision') === 'allow' ? { code: await issueCode(host.db, host.id, consent) } : { error: 'access_denied' };
	return new Response(null, { status: 303, headers: { location: appRedirect(origin, consent.request, params), 'cache-control': 'no-store' } });
};
