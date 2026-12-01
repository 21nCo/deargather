const PROBE_ORIGIN = 'https://redirect-check.invalid';

/**
 * Return a same-site path (path + query + hash) for a post-sign-in redirect, or `fallback`.
 * Shared by server and browser so both apply exactly the same rule.
 *
 * Browsers strip tabs/newlines and treat `\` like `/` when parsing URLs, so `/\t/evil.example`
 * would become `//evil.example`. Reject control characters and backslashes outright, then let the
 * URL parser decide the origin.
 */
export function safeNext(next: string | null | undefined, fallback = ''): string {
	if (!next || !next.startsWith('/') || next.length > 2048) return fallback;
	if (/[\u0000-\u001f\u007f\\]/.test(next)) return fallback;
	let url: URL;
	try {
		url = new URL(next, PROBE_ORIGIN);
	} catch {
		return fallback;
	}
	if (url.origin !== PROBE_ORIGIN) return fallback;
	const out = url.pathname + url.search + url.hash;
	// Dot segments can normalise to a protocol-relative path: "/.//evil" → "//evil".
	if (out.startsWith('//') || new URL(out, PROBE_ORIGIN).origin !== PROBE_ORIGIN) return fallback;
	return out;
}
