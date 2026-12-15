import { error, json, type RequestHandler } from '@sveltejs/kit';
import { hit, ipBucket, limitKey, normalizeEmailKey, SIGN_IN_LIMITS, sweep } from '#lib/server/limits.ts';
import { env } from 'cloudflare:workers';
import { oauthEndpoint, serveAuthorize, serveOAuthEndpoint, withCors } from '#lib/server/oauth-route.ts';
import { normalizeEmail } from '#lib/server/account-closure.ts';

const rateLimited = () =>
	json(
		{ ok: false, error: { code: 'AUTHFN_RATE_LIMITED', message: 'Too many attempts. Try again later.', retryable: true } },
		{ status: 429, headers: { 'retry-after': '600' } }
	);

/** authfn's router owns everything under /auth (OTP send/verify, session, sign-out). */
export const fallback: RequestHandler = async (event) => {
	const { request, url, locals } = event;
	if (!locals.auth) error(503, 'Sign-in is unavailable');
	const path = url.pathname.replace(/\/+$/, '');

	// Account closure: AuthFn's route deletes the account after DearGather's beforeAccountDelete hook
	// has copied the private export and removed the invitations (src/lib/server/account-closure.ts).
	// Only a signed-in browser session can close an account, and only after typing its email address.
	if (request.method === 'DELETE' && path === '/auth/account') {
		const refuse = (status: number, code: string, message: string) => json({ ok: false, error: { code, message } }, { status });
		// Cookie sessions only: AuthFn's route would also accept a bearer credential, which skips its CSRF check.
		if (request.headers.has('authorization')) return refuse(401, 'AUTHFN_UNAUTHENTICATED', 'Sign in to close your account');
		const session = await locals.getSession();
		if (!session || session.type !== 'session') return refuse(401, 'AUTHFN_UNAUTHENTICATED', 'Sign in to close your account');
		const length = Number(request.headers.get('content-length') ?? NaN);
		if (!(length > 0 && length <= 4096)) return refuse(413, 'CONFIRMATION_REQUIRED', 'Type your account email address to confirm');
		const body = (await request.clone().text().then((text) => JSON.parse(text.slice(0, 4096))).catch(() => null)) as { confirm?: unknown } | null;
		const email = session.subject.email;
		if (!email || typeof body?.confirm !== 'string' || normalizeEmail(body.confirm) !== normalizeEmail(email)) {
			return refuse(400, 'CONFIRMATION_REQUIRED', 'Type your account email address to confirm');
		}
		if (!env.MEDIA) return refuse(503, 'STORAGE_UNAVAILABLE', 'Account closure is unavailable right now');
	}

	// API keys are DearGather's MCP credentials and are managed only through the dashboard and
	// OAuth (src/lib/server/agent-tokens.ts), which apply their kinds, caps and rate-limit identity.
	if (path === '/auth/api-keys' || path.startsWith('/auth/api-keys/')) error(404, 'Not found');

	// The only sign-in rate limits (atomic in D1, see limits.ts): per IP first, so random
	// addresses can't grow the table from one client; then code emails per IP; then per address.
	if (request.method === 'POST' && (path === '/auth/otp/send' || path === '/auth/otp/verify')) {
		const ip = ipBucket(request.headers.get('cf-connecting-ip'));
		const perIp = await hit(env.DB, await limitKey('otp-ip', ip), SIGN_IN_LIMITS.ip.limit, SIGN_IN_LIMITS.ip.windowSeconds);
		// Occasionally clear windows that ended over an hour ago.
		if (Math.random() < 0.02) await sweep(env.DB, 3600).catch(() => undefined);
		if (!perIp.allowed) return rateLimited();

		if (path === '/auth/otp/send') {
			const { limit, windowSeconds } = SIGN_IN_LIMITS.sendIp;
			if (!(await hit(env.DB, await limitKey('otp-send-ip', ip), limit, windowSeconds)).allowed) return rateLimited();
		}

		const body = (await request
			.clone()
			.json()
			.catch(() => null)) as { email?: unknown } | null;
		const email = normalizeEmailKey(body?.email);
		if (email) {
			const kind = path.endsWith('/send') ? 'send' : 'verify';
			const { limit, windowSeconds } = SIGN_IN_LIMITS[kind];
			const result = await hit(env.DB, await limitKey(`otp-${kind}`, email), limit, windowSeconds);
			if (!result.allowed) return rateLimited();
		}
	}

	// The MCP OAuth provider (@authfn/oauth-provider, src/lib/server/oauth.ts) keeps DearGather's
	// per-IP limits on registration, token and revocation requests.
	const endpoint = path.startsWith('/auth/oauth/') ? oauthEndpoint(path) : undefined;
	if (endpoint === 'authorize' && request.method === 'GET') return serveAuthorize(event);
	if (endpoint) return serveOAuthEndpoint(event, endpoint);
	if (path === '/auth/.well-known/oauth-authorization-server') return withCors(await locals.auth.router.handle(request), 'metadata');

	return locals.auth.router.handle(request);
};
