import { createProtectedResourceMetadata } from '@mcpfn/auth';
import { json, type RequestHandler } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import { MCP_SCOPE } from '#lib/server/agent-tokens.ts';
import { isLoopbackOrigin, mcpResource } from '#lib/server/oauth.ts';

/** RFC 9728: where MCP clients find out how to get a token for /mcp. */
export const GET: RequestHandler = ({ url }) => {
	const origin = env.PUBLIC_ORIGIN || url.origin;
	const metadata = createProtectedResourceMetadata({
		resource: mcpResource(origin),
		authorizationServers: [origin],
		allowInsecureLoopbackAuthorizationServers: isLoopbackOrigin(origin),
		scopesSupported: [MCP_SCOPE],
		resourceName: 'DearGather'
	});
	return json(metadata, { headers: { 'cache-control': 'public, max-age=300', 'access-control-allow-origin': '*' } });
};
