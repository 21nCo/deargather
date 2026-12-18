/**
 * Cross-site form-submission check (the same rule as SvelteKit's built-in one, which is turned off
 * in vite.config.ts because it can't exempt single routes).
 *
 * OAuth clients post `application/x-www-form-urlencoded` to the token and revocation endpoints
 * from their own servers or apps (RFC 6749), so those are exempt. They don't rely on cookies: a
 * code is redeemed with its PKCE verifier and a token with the token itself.
 */
/**
 * Referrer policy for pages that hold a secret and post a form. Never `no-referrer` on such a page:
 * with it, browsers send `Origin: null` on the page's own form posts, which isCrossSiteForm refuses.
 * `same-origin` still sends the site's origin to itself and sends no `Referer` to any other site.
 */
export const FORM_PAGE_REFERRER_POLICY = 'same-origin';

const EXEMPT = new Set(['/auth/oauth/token', '/auth/oauth/revoke', '/oauth/token', '/oauth/revoke']);
const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const FORM_TYPES = ['application/x-www-form-urlencoded', 'multipart/form-data', 'text/plain'];

export function isCrossSiteForm(request: Request, url: URL): boolean {
	if (!MUTATING.has(request.method) || EXEMPT.has(url.pathname)) return false;
	const type = request.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase();
	if (type && !FORM_TYPES.includes(type)) return false;
	return request.headers.get('origin') !== url.origin;
}
