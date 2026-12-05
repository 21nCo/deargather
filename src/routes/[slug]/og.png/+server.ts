import { error, redirect } from '@sveltejs/kit';
import { waitUntil } from 'cloudflare:workers';
import { findPublicInvitation, NOINDEX } from '#lib/server/invitations.ts';
import { legacySampleSlug } from '#lib/server/seed.ts';
import { hasValidSlugFormat } from '#lib/server/slugs.ts';
import { ogCard, ogVersion } from '#lib/server/og.ts';
import { renderOgPng } from '#lib/server/og-render.ts';
import type { RequestHandler } from './$types';

/**
 * The link-preview image of a published invitation, at `?v=<version>`. Any other `v` (or none)
 * redirects to the current one, so each version is rendered at most once per edge cache and
 * made-up versions can't force new renders.
 */
export const GET: RequestHandler = async ({ params, url, locals, fetch }) => {
	if (!hasValidSlugFormat(params.slug)) error(404, 'Not found');
	// Looked up on every request, so an unpublished or renamed invitation stops serving its image.
	const invitation = await findPublicInvitation(locals.db, params.slug);
	if (!invitation) {
		// Link previews already shared with an earlier sample slug.
		const moved = legacySampleSlug(params.slug);
		if (moved) redirect(308, `/${moved}/og.png${url.search}`);
		error(404, 'Not found');
	}

	const version = ogVersion(invitation.content, invitation.design);
	const canonical = new URL(`/${params.slug}/og.png?v=${version}`, url.origin);
	if (url.search !== canonical.search) redirect(302, canonical.pathname + canonical.search);

	// The Workers edge cache (absent in Node-based tooling).
	const cache = typeof caches === 'undefined' ? undefined : (caches as unknown as { default: Cache }).default;
	const key = new Request(canonical);
	const hit = await cache?.match(key);
	if (hit) {
		if (!invitation.noindex) return hit;
		// Set on the way out too: images cached before the header existed were stored without it.
		const response = new Response(hit.body, hit);
		response.headers.set('x-robots-tag', NOINDEX);
		return response;
	}

	const png = await renderOgPng(ogCard(invitation.content, invitation.design), fetch);
	const response = new Response(png as BodyInit, {
		headers: {
			'content-type': 'image/png',
			'cache-control': 'public, max-age=604800, immutable',
			'x-content-type-options': 'nosniff',
			...(invitation.noindex ? { 'x-robots-tag': NOINDEX } : {})
		}
	});
	if (cache) waitUntil(cache.put(key, response.clone()).catch(() => {}));
	return response;
};
