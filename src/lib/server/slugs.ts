/** Top-level paths that can never be used as an invitation slug. */
export const RESERVED_SLUGS = new Set([
	'about',
	'admin',
	'api',
	'app',
	'assets',
	'auth',
	'blog',
	'create',
	'dashboard',
	'demo',
	'docs',
	'edit',
	'editor',
	'help',
	'login',
	'logout',
	'mcp',
	'oauth',
	'media',
	'preview',
	'pricing',
	'privacy',
	'rsvp',
	'security',
	'seed',
	'settings',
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
	return SLUG_PATTERN.test(slug) && !RESERVED_SLUGS.has(slug) && !slug.includes('--');
}
