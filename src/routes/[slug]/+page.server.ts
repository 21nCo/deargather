import { error, redirect } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import { findPublicInvitation, NOINDEX } from '#lib/server/invitations.ts';
import { legacySampleSlug } from '#lib/server/seed.ts';
import { isValidSlug } from '#lib/server/slugs.ts';
import { ogVersion } from '#lib/server/og.ts';
import type { Lang } from '#lib/invitation/schema.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params, url, setHeaders, locals }) => {
	const validSlug = isValidSlug(params.slug);
	// Published invitations from D1; the built-in sample invitations as a fallback.
	const invitation = validSlug ? await findPublicInvitation(locals.db, params.slug) : undefined;
	if (!invitation && validSlug) {
		const moved = legacySampleSlug(params.slug);
		if (moved) redirect(308, `/${moved}${url.search}`);
	}

	// Recheck real links on each visit. A cached page can outlive a deletion and
	// show an RSVP error when its fresh reply request gets a 404.
	setHeaders({
		'cache-control': invitation?.sample ? 'public, max-age=60, s-maxage=300' : 'private, no-store',
		// Only the built-in samples may be indexed.
		...(invitation && !invitation.sample ? { 'x-robots-tag': NOINDEX } : {})
	});
	if (!invitation) error(404, 'Invitation not found');

	const { content } = invitation;
	const requested = url.searchParams.get('lang') as Lang | null;
	const lang = requested && content.languages.available.includes(requested) ? requested : content.languages.default;

	return {
		slug: invitation.slug,
		title: invitation.title,
		design: invitation.design,
		content,
		lang,
		skipGate: url.searchParams.get('gate') === '0',
		ogVersion: ogVersion(content, invitation.design),
		turnstileSiteKey: env?.TURNSTILE_SITE_KEY,
		noindex: !invitation.sample
	};
};
