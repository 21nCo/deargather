import { json, type RequestHandler } from '@sveltejs/kit';
import { createAuthFnTokenAuthority, createOAuthResourceServerHandler } from '@mcpfn/auth';
import { env } from 'cloudflare:workers';
import { eq } from 'drizzle-orm';
import { authenticateAgent, MCP_SCOPE, TOKEN_PREFIX, type Agent } from '#lib/server/agent-tokens.ts';
import { users } from '#lib/server/db/schema.ts';
import { hit, limitKey } from '#lib/server/limits.ts';
import { sendPublishRequestEmail } from '#lib/server/mail.ts';
import { clientName, isLoopbackOrigin, mcpResource, verifyMcpAccessToken } from '#lib/server/oauth.ts';
import { getOwnedInvitation } from '#lib/server/invitations.ts';
import { ownFileReader, ownHosts } from '#lib/server/own-files.ts';
import { CONTEXT_KEY, mcpHandler } from '#lib/server/mcp/server.ts';
import type { McpContext } from '#lib/server/mcp/tools.ts';

/** Room for one base64 upload (12 MB of music) plus the JSON around it. */
const MAX_BODY_BYTES = 17 * 1024 * 1024;
/** Messages (tool calls and others) per token per hour; each message in a batch counts. */
const CALLS_PER_HOUR = 600;
/** Uploads per host per hour (shared with the editor's limit key). */
const UPLOADS_PER_HOUR = 120;
/** New invitations an agent may create per host per hour. */
const CREATES_PER_HOUR = 20;
/** Publish-request emails per host per hour (requests beyond this are still recorded). */
const PUBLISH_EMAILS_PER_HOUR = 5;

/** Read a body up to `max` bytes, stopping as soon as it's larger (even without Content-Length). */
async function readLimited(request: Request, max: number): Promise<Uint8Array | null> {
	if (!request.body) return new Uint8Array();
	const reader = request.body.getReader();
	const chunks: Uint8Array[] = [];
	let total = 0;
	for (;;) {
		const { done, value } = await reader.read();
		if (done) break;
		total += value.byteLength;
		if (total > max) {
			await reader.cancel().catch(() => undefined);
			return null;
		}
		chunks.push(value);
	}
	const out = new Uint8Array(total);
	let offset = 0;
	for (const c of chunks) {
		out.set(c, offset);
		offset += c.byteLength;
	}
	return out;
}

/** Rejects a token the AuthFn OAuth provider doesn't report active for /mcp (answered 401 with a challenge). */
class InvalidTokenError extends Error {}

/** MCP over Streamable HTTP (@mcpfn/core). Agents authenticate with a host's personal token or an OAuth access token. */
export const POST: RequestHandler = async ({ request, url, locals, fetch }) => {
	// Browsers must not be able to drive this endpoint from other sites (DNS rebinding / CSRF).
	const requestOrigin = request.headers.get('origin');
	if (requestOrigin && requestOrigin !== url.origin) return json({ error: 'Cross-site request' }, { status: 403 });
	const db = locals.db;
	if (!db) return json({ error: 'Unavailable' }, { status: 503 });
	const origin = env.PUBLIC_ORIGIN || url.origin;
	const resource = mcpResource(origin);
	// Access tokens from AuthFn's OAuth provider, checked against its tables on every request, so
	// a disconnected app or revoked token stops working at once.
	const oauthTokens = createAuthFnTokenAuthority({
		issuer: origin,
		verifyAccessToken: (token) => verifyMcpAccessToken(db, origin, token)
	}).verifier(resource, { invalidTokenError: InvalidTokenError, allowInsecureLoopbackResource: isLoopbackOrigin(origin) });

	const serve = createOAuthResourceServerHandler(
		async (req, options) => {
			const authInfo = options!.authInfo!;
			const agent = authInfo.extra!.agent as Agent;

			const tooMany = () =>
				json(
					{ jsonrpc: '2.0', id: null, error: { code: -32000, message: 'Too many requests. Try again later.' } },
					{ status: 429, headers: { 'retry-after': '600' } }
				);
			const rateKey = await limitKey('mcp', agent.limitId);
			if (!(await hit(env.DB, rateKey, CALLS_PER_HOUR, 3600)).allowed) return tooMany();

			if (Number(req.headers.get('content-length') ?? 0) > MAX_BODY_BYTES) return json({ error: 'Request too large' }, { status: 413 });
			const raw = await readLimited(req, MAX_BODY_BYTES);
			if (!raw) return json({ error: 'Request too large' }, { status: 413 });
			// Every message in a batch counts against the limit (the request already counted once).
			let batch = 0;
			let parsed: unknown;
			let isJson = false;
			try {
				parsed = JSON.parse(new TextDecoder().decode(raw));
				isJson = true;
				if (Array.isArray(parsed)) batch = parsed.length;
			} catch {
				// McpFn answers with a parse error.
			}
			if (batch > 20) return json({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid batch' } }, { status: 400 });
			for (let i = 1; i < batch; i++) if (!(await hit(env.DB, rateKey, CALLS_PER_HOUR, 3600)).allowed) return tooMany();

			const ctx: McpContext = {
				db,
				d1: env.DB,
				bucket: env.MEDIA,
				agent,
				origin,
				fetch,
				readOwnFile: ownFileReader({
					hosts: ownHosts(origin, url.origin, env.ALIAS_HOSTS),
					media: env.MEDIA,
					assets: env.ASSETS,
					// Only the account's own uploads can be copied from the site.
					mediaAllowed: async (id) => !!(await getOwnedInvitation(db, id, agent.ownerId))
				}),
				allowUpload: async () => (await hit(env.DB, await limitKey('upload', agent.ownerId), UPLOADS_PER_HOUR, 3600)).allowed,
				allowCreate: async () => (await hit(env.DB, await limitKey('mcp-create', agent.ownerId), CREATES_PER_HOUR, 3600)).allowed,
				async notifyPublishRequest(invitation, note) {
					try {
						if (!(await hit(env.DB, await limitKey('publish-email', agent.ownerId), PUBLISH_EMAILS_PER_HOUR, 3600)).allowed) return;
						const user = await db.select({ email: users.primaryEmail }).from(users).where(eq(users.id, agent.ownerId)).get();
						if (!user?.email) return;
						await sendPublishRequestEmail(env, {
							to: user.email,
							agentName: agent.name,
							invitationTitle: invitation.title,
							note,
							link: `${origin}/dashboard/${invitation.id}`
						});
					} catch (e) {
						console.error('publish request email failed', e);
					}
				}
			};

			const mcp = await mcpHandler();
			// Hand over the body parsed above so the transport never buffers or parses it again
			// (mcpfn bundles its own copy of the MCP SDK transport). Unparsable bodies go through
			// as-is so it answers with the standard parse error.
			const headers = new Headers(req.headers);
			if (isJson) headers.delete('content-length');
			const response = await mcp(
				new Request(req.url, { method: 'POST', headers, body: isJson ? null : (raw as Uint8Array<ArrayBuffer>) }),
				{
					authInfo: { ...authInfo, extra: { ...authInfo.extra, [CONTEXT_KEY]: ctx } },
					...(isJson ? { parsedBody: parsed } : {})
				}
			);
			response.headers.set('cache-control', 'no-store');
			return response;
		},
		{
			resource,
			authorizationServers: [origin],
			allowInsecureLoopbackAuthorizationServers: isLoopbackOrigin(origin),
			scopesSupported: [MCP_SCOPE],
			resourceName: 'DearGather',
			requiredScopes: [MCP_SCOPE],
			// The verifier only admits credentials without expiry for personal agent keys.
			allowTokensWithoutExpiry: true,
			verifier: {
				async verifyAccessToken(token) {
					if (token.startsWith(TOKEN_PREFIX)) {
						const agent = await authenticateAgent(db, token);
						if (!agent) throw new InvalidTokenError('Invalid token');
						return { token, clientId: agent.limitId, scopes: [MCP_SCOPE], expiresAt: agent.expiresAt, resource: new URL(resource), extra: { agent } };
					}
					const info = await oauthTokens.verifyAccessToken(token);
					const ownerId = info.extra?.subject;
					const grantId = info.extra?.grantId;
					if (typeof ownerId !== 'string' || typeof grantId !== 'string') throw new InvalidTokenError('Invalid token');
					// One rate-limit bucket per connected app (host and client), however many grants it holds.
					const agent: Agent = { limitId: `app:${ownerId}:${info.clientId}`, ownerId, name: await clientName(db, info.clientId), expiresAt: info.expiresAt };
					return { ...info, extra: { ...info.extra, agent } };
				}
			}
		}
	);
	return serve(request);
};

/** No server-to-client stream: this server only answers requests. */
export const GET: RequestHandler = () => new Response('Method not allowed', { status: 405, headers: { allow: 'POST' } });
export const DELETE: RequestHandler = () => new Response('Method not allowed', { status: 405, headers: { allow: 'POST' } });
