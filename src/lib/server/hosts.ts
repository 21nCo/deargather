/**
 * Where a request to an alias host (an old or extra domain listed in ALIAS_HOSTS) should go:
 * the same path and query on PUBLIC_ORIGIN. Undefined for every other host.
 */
export function aliasRedirect(url: URL, aliasHosts: string | undefined, origin: string | undefined): string | undefined {
	if (!aliasHosts || !origin) return undefined;
	const hosts = aliasHosts
		.split(',')
		.map((h) => h.trim().toLowerCase())
		.filter(Boolean);
	if (!hosts.includes(url.hostname.toLowerCase())) return undefined;
	const target = new URL(origin);
	// Never redirect a host to itself.
	if (target.hostname.toLowerCase() === url.hostname.toLowerCase()) return undefined;
	// Set the path on the target instead of resolving it, so a path like `//evil.example`
	// can never change the host.
	target.pathname = url.pathname;
	target.search = url.search;
	return target.href;
}
