/**
 * Read-only mode, for moving the data to another database: pages keep working, but every request that
 * could change data is turned away until the move is done. Switched on with the `READ_ONLY` var
 * (`wrangler deploy --env <env> --var READ_ONLY:1`); any other value, or none, leaves it off.
 */
export const isReadOnly = (value: string | undefined): boolean => value === '1';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const OAUTH_ENDPOINTS = new Set(['/auth/oauth/register', '/auth/oauth/token', '/auth/oauth/revoke', '/oauth/register', '/oauth/token', '/oauth/revoke']);

import { READ_ONLY_MESSAGE } from '../read-only-message.ts';

export { READ_ONLY_MESSAGE };

/** The 503 for a request that could write while read-only mode is on, else undefined. */
export function readOnlyResponse(request: Request, value: string | undefined): Response | undefined {
	if (!isReadOnly(value) || SAFE_METHODS.has(request.method)) return undefined;
	const headers = {
		'retry-after': '600',
		'cache-control': 'no-store',
		// Readable from other sites too (browser OAuth clients), so they see the 503 rather than a network error.
		'access-control-allow-origin': '*'
	};
	const init = { status: 503, headers };
	const path = new URL(request.url).pathname.replace(/\/+$/, '');

	// SvelteKit form actions submitted with `use:enhance` expect an ActionResult; an error result opens the
	// error page, which shows this message (src/routes/+error.svelte).
	if (request.headers.get('x-sveltekit-action') === 'true') {
		return Response.json({ type: 'error', status: 503, error: { message: READ_ONLY_MESSAGE } }, init);
	}
	// OAuth clients read RFC 6749 error objects at the machine-facing endpoints (not the consent form).
	if (OAUTH_ENDPOINTS.has(path)) {
		return Response.json({ error: 'temporarily_unavailable', error_description: READ_ONLY_MESSAGE }, init);
	}
	if (request.headers.get('accept')?.includes('application/json')) {
		// `error` is the code JSON callers (the RSVP form) map to their own copy.
		return Response.json({ error: 'paused', message: READ_ONLY_MESSAGE }, init);
	}
	return new Response(READ_ONLY_MESSAGE, { ...init, headers: { ...headers, 'content-type': 'text/plain; charset=utf-8' } });
}
