import { authfn, authFnPlugins } from 'authfn';
import { authFnEmailOtpPlugin } from '@authfn/email-otp';
import { authFnApiKeyPlugin } from '@authfn/api-keys';
import { authFnOAuthProviderPlugin } from '@authfn/oauth-provider';

/**
 * Side-effect-free auth declaration. The superfunctions CLI reads it to generate the
 * SQLite schema; the runtime server is created per request in ./auth.ts.
 */
export const authApp = authfn({
	namespace: 'authfn',
	basePath: '/auth',
	cookie: { prefix: 'dg', sameSite: 'lax' },
	// The emailed code proves control of the address, so "sign up" with an existing email signs in.
	accountLinking: { otpSignUpExistingUser: true },
	// MCP credentials: personal agent tokens are authfn API keys (src/lib/server/agent-tokens.ts);
	// apps that connect with OAuth get tokens from the OAuth provider (src/lib/server/oauth.ts).
	scopes: { deargather: ['mcp'] },
	plugins: authFnPlugins(authFnEmailOtpPlugin(), authFnApiKeyPlugin({ secretPrefix: 'dg_' }), authFnOAuthProviderPlugin())
});
