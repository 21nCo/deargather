import { isMediaKey } from './media.ts';

/**
 * Reads a file on the app's own site without a public fetch: a Worker that fetches its own custom domain gets
 * Cloudflare's HTTP 522. Uploaded photos and music (`/media/<key>`) come from the media bucket, and only from
 * invitations `mediaAllowed` accepts (the agent's own account), so a copy can't move another host's draft photo.
 * Anything else comes from the static assets binding, which serves only the build's static files (sample photos,
 * fonts) and never runs the app's routes, so no page, export or API answer can come back this way.
 *
 * Returns undefined for a URL that isn't on one of `hosts` (host with port, as in `URL.host`), so the caller
 * fetches it as usual.
 */
export function ownFileReader(options: {
	hosts: string[];
	media: R2Bucket;
	assets: Fetcher | undefined;
	mediaAllowed: (invitationId: string) => Promise<boolean>;
}) {
	const hosts = new Set(options.hosts.map((h) => h.trim().toLowerCase()).filter(Boolean));
	return async (url: URL): Promise<Response | undefined> => {
		if (!hosts.has(url.host.toLowerCase())) return undefined;
		// As the site would read it: percent-encoded letters and digits decoded (`/%6dedia/` is `/media/`), and
		// repeated slashes folded, as Cloudflare does.
		const path = url.pathname.replace(/%(3[0-9]|[46][1-9a-f]|[57][0-9a])/gi, (_, hex: string) => String.fromCharCode(parseInt(hex, 16))).replace(/\/{2,}/g, '/');
		if (path.startsWith('/media/')) {
			let key: string;
			try {
				key = decodeURIComponent(path.slice('/media/'.length));
			} catch {
				return notFound();
			}
			if (!isMediaKey(key) || !(await options.mediaAllowed(key.split('/')[1]))) return notFound();
			const object = await options.media.get(key);
			if (!object) return notFound();
			return new Response(object.body, { headers: { 'content-length': String(object.size) } });
		}
		if (!options.assets) return notFound();
		const target = new URL(url.origin);
		target.pathname = path;
		const response = await options.assets.fetch(new Request(target, { headers: { accept: 'image/*,audio/*' } }));
		// The assets binding may redirect (for example to drop `.html`); a static photo or song never needs it.
		if (response.status >= 300 && response.status < 400) {
			await response.body?.cancel().catch(() => undefined);
			return notFound();
		}
		return response;
	};
}

/**
 * The hosts (with any port, as in `URL.host`) that are this deployment: its public origin, the origin a request came
 * in on, and its alias hostnames (served on the default https port).
 */
export function ownHosts(publicOrigin: string, requestOrigin: string, aliasHosts: string | undefined): string[] {
	return [new URL(publicOrigin).host, new URL(requestOrigin).host, ...(aliasHosts ?? '').split(',').map((h) => h.trim()).filter(Boolean)];
}

const notFound = () => new Response(null, { status: 404 });
