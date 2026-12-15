/** Top-level paths unavailable for new invitation links, including DearGather's separate landing site. */
export const RESERVED_SLUGS = new Set([
	'about',
	'admin',
	'api',
	'app',
	'assets',
	'auth',
	'blog',
	'brand',
	'closed-account',
	'create',
	'dashboard',
	'demo',
	'docs',
	'edit',
	'editor',
	'help',
	'hero',
	'indian-weddings',
	'login',
	'logout',
	'mcp',
	'oauth',
	'media',
	'preview',
	'pricing',
	'privacy',
	'robots.txt',
	'rsvp',
	'security',
	'seed',
	'settings',
	'shots',
	'signin',
	'signup',
	'static',
	'support',
	'templates',
	'terms',
	'well-known'
]);

export const SLUG_PATTERN = /^[a-z0-9](?:[a-z0-9-]{1,62}[a-z0-9])$/;

export function isValidSlug(slug: string): boolean {
	return hasValidSlugFormat(slug) && !RESERVED_SLUGS.has(slug);
}

/** Public lookups also accept links issued before their slug was reserved. */
export function hasValidSlugFormat(slug: string): boolean {
	return SLUG_PATTERN.test(slug) && !slug.includes('--');
}
