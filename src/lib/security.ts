/**
 * Vulnerability disclosure, with the commitments the owner approved for every 21n site (CX-92, after
 * skillplane.dev): acknowledgement within a few working days, coordinated disclosure within 90 days, and a
 * public postmortem within 14 days for incidents that affect users. No bounty and no response SLA. SECURITY.md
 * says the same for the repository.
 */

export const SECURITY_CONTACT = 'security@21n.co';
export const DISCLOSURE_DAYS = 90;
export const POSTMORTEM_DAYS = 14;

/** One year after this build (vite.config.ts): each deploy refreshes the security.txt expiry. */
export const SECURITY_TXT_EXPIRES = __SECURITY_TXT_EXPIRES__;

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

/**
 * The origin security.txt names for a request. RFC 9116 wants its URIs on https, and a plain-http request (the
 * hosts don't all redirect it) must still advertise the https policy; local development keeps its own origin.
 */
export function securityOrigin(url: URL): string {
	return url.protocol === 'http:' && !LOCAL_HOSTS.has(url.hostname) ? `https://${url.host}` : url.origin;
}

/** The RFC 9116 security.txt body for the site at `origin` (no trailing slash). */
export function securityTxt(origin: string, expires: string = SECURITY_TXT_EXPIRES): string {
	return [
		`Contact: mailto:${SECURITY_CONTACT}`,
		`Expires: ${expires}`,
		`Policy: ${origin}/security`,
		'Preferred-Languages: en',
		`Canonical: ${origin}/.well-known/security.txt`,
		''
	].join('\n');
}
