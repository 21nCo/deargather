import { error, type RequestHandler } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import { contentTypeFor, etagMatches, isMediaKey, parseRange } from '#lib/server/media.ts';
import { NOINDEX } from '#lib/server/invitations.ts';

/**
 * Uploaded photos and music. Keys are unguessable; files never change once written.
 * They all belong to real invitations, so image search must not index them either.
 */
const serve = (head: boolean): RequestHandler =>
	async ({ params, request }) => {
		const key = params.key ?? '';
		if (!isMediaKey(key)) error(404, 'Not found');

		const meta = await env.MEDIA.head(key);
		if (!meta) error(404, 'Not found');

		const headers = new Headers({
			'content-type': contentTypeFor(key),
			'cache-control': 'public, max-age=31536000, immutable',
			etag: meta.httpEtag,
			'accept-ranges': 'bytes',
			'x-content-type-options': 'nosniff',
			'content-security-policy': "default-src 'none'; sandbox",
			'x-robots-tag': NOINDEX
		});
		if (etagMatches(request.headers.get('if-none-match'), meta.httpEtag)) return new Response(null, { status: 304, headers });

		const range = parseRange(request.headers.get('range'), meta.size);
		if (range === 'invalid') {
			headers.set('content-range', `bytes */${meta.size}`);
			return new Response(null, { status: 416, headers });
		}
		if (head) {
			headers.set('content-length', String(meta.size));
			return new Response(null, { status: 200, headers });
		}
		const object = await env.MEDIA.get(key, range ? { range } : undefined);
		if (!object) error(404, 'Not found');
		if (range) {
			headers.set('content-range', `bytes ${range.offset}-${range.offset + range.length - 1}/${meta.size}`);
			headers.set('content-length', String(range.length));
			return new Response(object.body, { status: 206, headers });
		}
		headers.set('content-length', String(meta.size));
		return new Response(object.body, { status: 200, headers });
	};

export const GET = serve(false);
export const HEAD = serve(true);
