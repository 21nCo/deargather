/** Cloudflare's always-pass test keys, used locally and on the hosted dev environment (never production). */
export const TEST_SITE_KEY = '1x00000000000000000000AA';
const TEST_SECRET = '1x0000000000000000000000000000000AA';

/**
 * The secret that matches the configured site key: the real one from the Worker secret, or the
 * test secret when the site key is the test key and no secret is set (local development). Undefined when not set up.
 */
export function turnstileSecret(siteKey: string | undefined, secret: string | undefined): string | undefined {
	if (secret) return secret;
	return siteKey === TEST_SITE_KEY ? TEST_SECRET : undefined;
}

/** Check a Turnstile token with Cloudflare (siteverify). Network or API errors count as a failed check. */
export async function verifyTurnstile(
	secret: string,
	token: string,
	remoteIp: string | null,
	fetchFn: typeof fetch = fetch
): Promise<boolean> {
	if (!token) return false;
	const body = new FormData();
	body.set('secret', secret);
	body.set('response', token);
	if (remoteIp) body.set('remoteip', remoteIp);
	try {
		const r = await fetchFn('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body });
		if (!r.ok) return false;
		const data = (await r.json()) as { success?: boolean };
		return data.success === true;
	} catch {
		return false;
	}
}
