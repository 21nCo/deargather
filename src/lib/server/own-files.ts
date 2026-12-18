import { isMediaKey } from './media.ts';

/**
 * Reads a file on the app's own site without a public fetch: a Worker that fetches its own custom domain gets
 * Cloudflare's HTTP 522. Uploaded photos and music (`/media/<key>`) come from the media bucket, anything else from
 * the static assets binding, which serves only the build's static files (sample photos, fonts) and never runs the
 * app's routes, so no page, export or API answer can come back this way.
 *
 * Returns undefined for a URL on another host, so the caller fetches it as usual.
 */
export function ownFileReader(options: { hosts: string[]; media: R2Bucket; assets: Fetcher | undefined }) {
	const hosts = new Set(options.hosts.map((h) => h.trim().toLowerCase()).filter(Boolean));
	return async (url: URL): Promise<Response | undefined> => {
		if (!hosts.has(url.hostname.toLowerCase())) return undefined;
		if (url.pathname.startsWith('/media/')) {
			let key: string;
			try {
				key = decodeURIComponent(url.pathname.slice('/media/'.length));
			} catch {
				return notFound();
			}
			if (!isMediaKey(key)) return notFound();
			const object = await options.media.get(key);
			if (!object) return notFound();
			return new Response(object.body, { headers: { 'content-length': String(object.size) } });
		}
		if (!options.assets) return notFound();
		const response = await options.assets.fetch(new Request(new URL(url.pathname, url.origin), { headers: { accept: 'image/*,audio/*' } }));
		// The assets binding may redirect (for example to drop `.html`); a static photo or song never needs it.
		if (response.status >= 300 && response.status < 400) {
			await response.body?.cancel().catch(() => undefined);
			return notFound();
		}
		return response;
	};
}

/** The hostnames that are this deployment: its public origin, the host a request came in on, and its alias hosts. */
export function ownHosts(publicOrigin: string, requestOrigin: string, aliasHosts: string | undefined): string[] {
	return [new URL(publicOrigin).hostname, new URL(requestOrigin).hostname, ...(aliasHosts ?? '').split(',')];
}

const notFound = () => new Response(null, { status: 404 });
