import { error, redirect } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import { findPublicInvitation, NOINDEX } from '#lib/server/invitations.ts';
import { legacySampleSlug } from '#lib/server/seed.ts';
import { isValidSlug } from '#lib/server/slugs.ts';
import { ogVersion } from '#lib/server/og.ts';
import type { Lang } from '#lib/invitation/schema.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params, url, setHeaders, locals }) => {
	if (!isValidSlug(params.slug)) error(404, 'Invitation not found');

	// Published invitations from D1; the built-in sample invitations as a fallback.
	const invitation = await findPublicInvitation(locals.db, params.slug);
	if (!invitation) {
		const moved = legacySampleSlug(params.slug);
		if (moved) redirect(308, `/${moved}${url.search}`);
		error(404, 'Invitation not found');
	}

	const { content } = invitation;
	const requested = url.searchParams.get('lang') as Lang | null;
	const lang = requested && content.languages.available.includes(requested) ? requested : content.languages.default;

	// Real invitations stay out of search engines (header here, meta tag in the page); samples may be indexed.
	setHeaders({
		'cache-control': 'public, max-age=60, s-maxage=300',
		...(invitation.sample ? {} : { 'x-robots-tag': NOINDEX })
	});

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
