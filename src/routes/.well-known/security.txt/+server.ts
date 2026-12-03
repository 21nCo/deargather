import { securityOrigin, securityTxt } from '#lib/security.ts';
import type { RequestHandler } from './$types';

/** RFC 9116 security.txt, for whichever DearGather host serves it (deargather.co in production). */
export const GET: RequestHandler = ({ url }) =>
	new Response(securityTxt(securityOrigin(url)), {
		headers: {
			'cache-control': 'public, max-age=86400',
			'content-type': 'text/plain; charset=utf-8'
		}
	});
