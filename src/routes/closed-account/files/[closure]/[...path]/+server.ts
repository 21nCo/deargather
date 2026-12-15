import { error } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import { CLOSURE_COOKIE, openExportFile } from '#lib/server/account-closure.ts';
import type { RequestHandler } from './$types';

/** One file of a closed account's private export, for the verified former host until the deadline. */
export const GET: RequestHandler = async ({ cookies, locals, params }) => {
	if (!locals.db || !env?.MEDIA) error(503, 'Storage is unavailable');
	const file = await openExportFile({ db: locals.db, bucket: env.MEDIA }, cookies.get(CLOSURE_COOKIE), params.closure, params.path);
	if (!file) error(404, 'Not found');
	const name = params.path.slice(params.path.lastIndexOf('/') + 1).replace(/[^\w.-]/g, '_');
	return new Response(file.body, {
		headers: {
			'content-type': file.contentType,
			'content-length': String(file.bytes),
			'content-disposition': `attachment; filename="${name}"`,
			'cache-control': 'private, no-store',
			'x-content-type-options': 'nosniff',
			'referrer-policy': 'no-referrer'
		}
	});
};
