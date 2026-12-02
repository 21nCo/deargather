import { fail } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import { requireHost } from '#lib/server/guard.ts';
import { createAgentToken, listAgentTokens, MAX_AGENT_TOKENS, revokeAgentToken } from '#lib/server/agent-tokens.ts';
import { disconnectApp, listConnectedApps } from '#lib/server/oauth.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	const host = await requireHost(event);
	event.setHeaders({ 'cache-control': 'private, no-store' });
	const origin = env?.PUBLIC_ORIGIN || event.url.origin;
	const [tokens, apps] = await Promise.all([listAgentTokens(host.db, host.id), listConnectedApps(host.db, host.id, origin)]);
	return {
		mcpUrl: `${origin}/mcp`,
		max: MAX_AGENT_TOKENS,
		apps: apps.map((g) => ({
			id: g.id,
			name: g.name,
			createdAt: g.createdAt.toISOString(),
			refreshedAt: g.refreshedAt.toISOString()
		})),
		tokens: tokens.map((t) => ({
			id: t.id,
			name: t.name,
			createdAt: t.createdAt.toISOString(),
			lastUsedAt: t.lastUsedAt?.toISOString() ?? null
		}))
	};
};

export const actions: Actions = {
	create: async (event) => {
		const host = await requireHost(event);
		const form = await event.request.formData();
		const name = String(form.get('name') ?? '').trim();
		if (!name) return fail(400, { action: 'create' as const, error: 'Give the token a name, e.g. "Claude on my laptop".' });
		if (name.length > 60) return fail(400, { action: 'create' as const, error: 'Keep the name under 60 characters.' });
		const created = await createAgentToken(host.db, host.id, name);
		if (!created.ok) return fail(400, { action: 'create' as const, error: `You can have up to ${MAX_AGENT_TOKENS} tokens. Revoke one you no longer use.` });
		// Shown once; only its hash is stored.
		return { action: 'create' as const, token: created.token, name: created.name };
	},
	revoke: async (event) => {
		const host = await requireHost(event);
		const form = await event.request.formData();
		const id = String(form.get('id') ?? '');
		if (!id || !(await revokeAgentToken(host.db, host.id, id))) return fail(404, { action: 'revoke' as const, error: 'That token was already revoked.' });
		return { action: 'revoke' as const, revoked: true };
	},
	disconnect: async (event) => {
		const host = await requireHost(event);
		const form = await event.request.formData();
		const id = String(form.get('id') ?? '');
		if (!id || !(await disconnectApp(host.db, host.id, id))) return fail(404, { action: 'disconnect' as const, error: 'That app was already disconnected.' });
		return { action: 'disconnect' as const, disconnected: true };
	}
};
