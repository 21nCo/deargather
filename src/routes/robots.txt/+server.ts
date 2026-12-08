import type { RequestHandler } from './$types';

const productionOrigin = 'https://deargather.co';
const directives = 'User-agent: *\nDisallow:\n';

export const GET: RequestHandler = ({ url }) => {
	const sitemap = url.origin === productionOrigin ? `\nSitemap: ${productionOrigin}/sitemap.xml\n` : '';
	return new Response(directives + sitemap, {
		headers: { 'content-type': 'text/plain; charset=utf-8' }
	});
};
