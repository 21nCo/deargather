/**
 * Credentials for the MCP server, stored as authfn API keys (hashed, with expiry and revocation):
 * - `token`: a personal token a host creates in the dashboard and pastes into an agent's config;
 * - `access` / `refresh`: OAuth tokens issued to a connected app (see ./oauth.ts), tied to a grant.
 * The kind is kept in the key's metadata.
 */
import { drizzleAdapter } from '@superfunctions/db/adapters/drizzle';
import { authenticateApiKey, createApiKey, findApiKeyById, listApiKeysForUser, revokeApiKeyById } from 'authfn/core/api-keys';
import { AuthFnApiKeyRevokedError } from 'authfn/core/errors';
import { authApp } from './auth-app.ts';
import type { Db } from './db/client.ts';

/** Most personal tokens one host can have at a time. */
export const MAX_AGENT_TOKENS = 20;

/** The scope every MCP credential carries (registered in ./auth-app.ts). */
export const MCP_SCOPE = 'deargather:mcp';

export const TOKEN_PREFIX = 'dg_';

export type KeyKind = 'token' | 'access' | 'refresh';

type KeyConfig = Parameters<typeof createApiKey>[0];

const configs = new WeakMap<Db, KeyConfig>();

/** authfn's API-key functions, bound to this database. */
export function keyConfig(db: Db): KeyConfig {
	let config = configs.get(db);
	if (!config) {
		config = { database: drizzleAdapter({ db, dialect: 'sqlite' }), namespace: authApp.config.namespace, scopes: authApp.config.scopes };
		configs.set(db, config);
	}
	return config;
}

export interface IssuedKey {
	id: string;
	secret: string;
}

/** authfn accepts key names up to 128 UTF-8 bytes. */
const MAX_NAME_BYTES = 128;

/** `text` cut to at most `max` UTF-8 bytes, on a character boundary. */
export function clampBytes(text: string, max: number): string {
	const encoder = new TextEncoder();
	if (encoder.encode(text).byteLength <= max) return text;
	let out = '';
	let bytes = 0;
	for (const ch of text) {
		const size = encoder.encode(ch).byteLength;
		if (bytes + size > max) break;
		out += ch;
		bytes += size;
	}
	return out;
}

/** Create an MCP credential for a host. The secret is returned only here (only its hash is stored). */
export async function issueKey(
	db: Db,
	ownerId: string,
	input: { name: string; kind: KeyKind; expiresAt?: Date; grantId?: string },
	now = new Date()
): Promise<IssuedKey> {
	const created = await createApiKey(
		keyConfig(db),
		{
			userId: ownerId,
			name: clampBytes(input.name, MAX_NAME_BYTES).trim() || 'AI agent',
			scopes: [MCP_SCOPE],
			// The name is repeated here so authenticating needs no second lookup.
			metadata: { kind: input.kind, label: input.name, ...(input.grantId ? { grantId: input.grantId } : {}) },
			expiresAt: input.expiresAt
		},
		{ now: () => now, secretPrefix: TOKEN_PREFIX }
	);
	return { id: created.keyId, secret: created.secret };
}

/** Revoke one key of this host's; false when it doesn't exist, isn't theirs or was already revoked. */
export async function revokeKey(db: Db, ownerId: string, id: string, kind?: KeyKind): Promise<boolean> {
	const config = keyConfig(db);
	const record = await findApiKeyById(config, id);
	if (!record || record.userId !== ownerId || record.revokedAt) return false;
	if (kind && record.metadata?.kind !== kind) return false;
	await revokeApiKeyById(config, id, { userId: ownerId });
	return true;
}

export interface AgentTokenInfo {
	id: string;
	name: string;
	createdAt: Date;
	lastUsedAt: Date | null;
}

/** The host's current personal tokens, oldest first. */
export async function listAgentTokens(db: Db, ownerId: string): Promise<AgentTokenInfo[]> {
	const keys = await listApiKeysForUser(keyConfig(db), ownerId);
	return keys
		.filter((k) => k.metadata?.kind === 'token' && !k.revokedAt)
		.map((k) => ({
			id: k.id,
			name: typeof k.metadata?.label === 'string' ? k.metadata.label : (k.name ?? 'AI agent'),
			createdAt: k.createdAt,
			lastUsedAt: k.lastUsedAt ?? null
		}))
		.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
}

export type CreateTokenResult = { ok: true; id: string; name: string; token: string } | { ok: false; reason: 'limit' };

/**
 * A new personal token. The cap is checked before creating, so two tokens created at the same
 * moment by the same signed-in host could both pass it; that only lets a host exceed their own
 * limit by a request or two.
 */
export async function createAgentToken(db: Db, ownerId: string, name: string, now = new Date()): Promise<CreateTokenResult> {
	if ((await listAgentTokens(db, ownerId)).length >= MAX_AGENT_TOKENS) return { ok: false, reason: 'limit' };
	const clean = name.trim().slice(0, 60) || 'AI agent';
	const key = await issueKey(db, ownerId, { name: clean, kind: 'token' }, now);
	return { ok: true, id: key.id, name: clean, token: key.secret };
}

export function revokeAgentToken(db: Db, ownerId: string, id: string): Promise<boolean> {
	return revokeKey(db, ownerId, id, 'token');
}

export interface Agent {
	/** What rate limits count against: the personal token, or the app's grant. */
	limitId: string;
	ownerId: string;
	/** Shown to the host (publish requests, emails). */
	name: string;
	/** Seconds since the epoch; only OAuth access tokens expire. */
	expiresAt?: number;
}

export interface KeySession {
	keyId: string;
	ownerId: string;
	name: string;
	kind: KeyKind;
	grantId?: string;
	expiresAt?: Date;
}

/** The current key behind a secret (any kind), or undefined when unknown, revoked or expired. */
export async function authenticateKey(db: Db, secret: string, now = new Date()): Promise<KeySession | undefined> {
	if (!secret.startsWith(TOKEN_PREFIX) || secret.length > 200) return undefined;
	let session;
	try {
		session = await authenticateApiKey(keyConfig(db), secret, { now: () => now });
	} catch (e) {
		// A revoked key throws; it authenticates as no one. Other errors (e.g. the database) propagate.
		if (e instanceof AuthFnApiKeyRevokedError) return undefined;
		throw e;
	}
	if (!session || session.type !== 'api-key' || session.actorType !== 'user' || !session.scopes.includes(MCP_SCOPE)) return undefined;
	const meta = session.metadata ?? {};
	const kind = meta.kind;
	if (kind !== 'token' && kind !== 'access' && kind !== 'refresh') return undefined;
	return {
		keyId: session.credential.id,
		ownerId: session.actorId,
		name: typeof meta.label === 'string' && meta.label ? meta.label : 'AI agent',
		kind,
		grantId: typeof meta.grantId === 'string' ? meta.grantId : undefined,
		expiresAt: session.expiresAt
	};
}

/** The agent behind a bearer secret for the MCP server: a personal token or an OAuth access token. */
export async function authenticateAgent(db: Db, secret: string, now = new Date()): Promise<Agent | undefined> {
	const key = await authenticateKey(db, secret, now);
	if (!key || key.kind === 'refresh') return undefined;
	if (key.kind === 'access' && (!key.grantId || !key.expiresAt)) return undefined;
	return {
		limitId: key.kind === 'access' ? `grant:${key.grantId}` : key.keyId,
		ownerId: key.ownerId,
		name: key.name,
		expiresAt: key.expiresAt ? Math.floor(key.expiresAt.getTime() / 1000) : undefined
	};
}
