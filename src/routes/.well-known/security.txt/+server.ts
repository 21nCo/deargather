import { httpsLocation, securityTxt } from '#lib/security.ts';
import type { RequestHandler } from './$types';

/** RFC 9116 security.txt, for whichever DearGather host serves it (deargather.co in production), over https only. */
export const GET: RequestHandler = ({ url }) => {
	const location = httpsLocation(url);
	if (location) return new Response(null, { status: 308, headers: { location } });
	return new Response(securityTxt(url.origin), {
		headers: {
			'cache-control': 'public, max-age=86400',
			'content-type': 'text/plain; charset=utf-8'
		}
	});
};
