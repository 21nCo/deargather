import { error, type RequestHandler } from '@sveltejs/kit';
import { requireHost } from '#lib/server/guard.ts';
import { CSRF_COOKIE, decide } from '#lib/server/oauth.ts';

/**
 * The host's answer on the consent page, recorded with the AuthFn OAuth provider. A plain
 * endpoint rather than a form action, because the answer is a redirect to the app (another site),
 * which form actions don't allow.
 */
export const POST: RequestHandler = async (event) => {
	// Only the consent page itself may submit (SvelteKit also checks the origin of form posts).
	if (event.request.headers.get('origin') !== event.url.origin) error(403, 'Cross-site request');
	const host = await requireHost(event);
	if (!event.locals.auth) error(503, 'Sign-in is unavailable');
	const form = await event.request.formData();
	const params = Object.fromEntries(new URLSearchParams(String(form.get('query') ?? '')));
	const result = await decide(event.locals.auth.router, event.url.origin, params, form.get('decision') === 'allow' ? 'approve' : 'deny', {
		cookie: event.request.headers.get('cookie'),
		csrf: event.cookies.get(CSRF_COOKIE),
		db: host.db,
		userId: host.id
	});
	if ('error' in result) error(400, result.error);
	return new Response(null, { status: 303, headers: { location: result.redirectTo, 'cache-control': 'no-store' } });
};
