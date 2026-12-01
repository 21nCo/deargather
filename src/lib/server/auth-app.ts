import { authfn, authFnPlugins } from 'authfn';
import { authFnEmailOtpPlugin } from '@authfn/email-otp';
import { authFnApiKeyPlugin } from '@authfn/api-keys';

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
	// Agent tokens and OAuth access tokens for the MCP server are authfn API keys (src/lib/server/agent-tokens.ts).
	scopes: { deargather: ['mcp'] },
	plugins: authFnPlugins(authFnEmailOtpPlugin(), authFnApiKeyPlugin({ secretPrefix: 'dg_' }))
});
