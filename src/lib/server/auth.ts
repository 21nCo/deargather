import { drizzleAdapter } from '@superfunctions/db/adapters/drizzle';
import type { AuthFnServer } from 'authfn';
import { authApp } from './auth-app.ts';
import { getDb } from './db/client.ts';
import { sendSignInEmail, type MailEnv } from './mail.ts';
import { oauthProviderRuntime } from './oauth.ts';
import { safeNext } from '../redirect.ts';

export { safeNext };

export type AuthEnv = MailEnv & { DB: D1Database; PUBLIC_ORIGIN: string };

const servers = new WeakMap<D1Database, AuthFnServer>();

/** The authfn server for this environment, built once per isolate. */
export function getAuth(env: AuthEnv): AuthFnServer {
	const existing = servers.get(env.DB);
	if (existing) return existing;

	const server = authApp.createServer({
		database: drizzleAdapter({ db: getDb(env.DB), dialect: 'sqlite' }),
		environment: {
			resolve(request) {
				const origin = new URL(request.url).origin;
				return {
					issuer: origin,
					baseUrl: origin,
					// Plain-http localhost can't hold Secure cookies.
					cookie: { secure: origin.startsWith('https://') }
				};
			}
		},
		// Sign-in rate limits are applied in front of authfn, atomically in D1
		// (src/routes/auth/[...path]/+server.ts, src/lib/server/limits.ts). authfn's own limiter
		// shares one counter across routes and needs per-request KV writes, so it stays off.
		pluginRuntime: {
			// MCP clients sign in through AuthFn's OAuth provider (src/lib/server/oauth.ts).
			oauthProvider: oauthProviderRuntime(env.PUBLIC_ORIGIN),
			emailOtp: {
				challengeTtlSeconds: 600,
				maxAttempts: 5,
				delivery: {
					async send({ email, code, metadata }) {
						// Links always point at the configured origin, never at anything the client sent.
						const origin = env.PUBLIC_ORIGIN;
						const next = safeNext(typeof metadata?.next === 'string' ? metadata.next : '');
						const params = new URLSearchParams({ email, code });
						if (next) params.set('next', next);
						await sendSignInEmail(env, { to: email, code, link: `${origin}/login/verify#${params}` });
						return { sent: true };
					}
				}
			}
		},
		hooks: {
			// Replace client-supplied metadata with only the post-sign-in path (from ?next=).
			beforeChallengeSend(ctx, input) {
				const next = ctx.request ? new URL(ctx.request.url).searchParams.get('next') : '';
				return { ...input, metadata: { next: safeNext(next) } };
			}
		}
	});
	servers.set(env.DB, server);
	return server;
}

