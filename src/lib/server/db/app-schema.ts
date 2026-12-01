import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import type { Design, InvitationContent } from '../../invitation/schema.ts';
import { users } from './generated/authfn-schema.ts';

/**
 * One row per invitation. `content`/`design` are the host's working draft;
 * `published*` is the snapshot guests see, so editing never changes the live page
 * until the host publishes again.
 */
export const invitations = sqliteTable(
	'invitations',
	{
		id: text('id').primaryKey().notNull(),
		ownerId: text('owner_id')
			.notNull()
			.references(() => users.id),
		slug: text('slug').notNull(),
		title: text('title').notNull(),
		design: text('design', { mode: 'json' }).$type<Design>().notNull(),
		content: text('content', { mode: 'json' }).$type<InvitationContent>().notNull(),
		publishedDesign: text('published_design', { mode: 'json' }).$type<Design>(),
		publishedContent: text('published_content', { mode: 'json' }).$type<InvitationContent>(),
		publishedAt: integer('published_at', { mode: 'timestamp_ms' }),
		/** The draft version (updatedAt) that the published snapshot was copied from. */
		publishedVersion: integer('published_version', { mode: 'timestamp_ms' }),
		/** Client-generated id of the save that wrote the current draft (lets the editor recognise its own saves). */
		lastSaveId: text('last_save_id'),
		createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
		updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull()
	},
	(t) => ({
		slugIdx: uniqueIndex('idx_invitations_slug').on(t.slug),
		ownerIdx: index('idx_invitations_owner_updated').on(t.ownerId, t.updatedAt)
	})
);

export type InvitationRow = typeof invitations.$inferSelect;

/** Atomic fixed-window counters (see src/lib/server/limits.ts). */
export const rateLimits = sqliteTable('rate_limits', {
	key: text('key').primaryKey().notNull(),
	windowStart: integer('window_start').notNull(),
	count: integer('count').notNull()
});

/** One row per stored photo or music file; the per-invitation quota is computed from these. */
export const mediaFiles = sqliteTable(
	'media_files',
	{
		key: text('key').primaryKey().notNull(),
		invitationId: text('invitation_id').notNull(),
		bytes: integer('bytes').notNull(),
		createdAt: integer('created_at').notNull()
	},
	(t) => ({ invitationIdx: index('idx_media_files_invitation').on(t.invitationId, t.createdAt) })
);

/**
 * One reply per guest household and invitation, keyed by phone number: answering again with
 * the same number updates the reply. `events` maps each function's id to how many people come
 * (0 = not coming). `editTokenHash` matches the cookie on the device that sent the reply, which
 * is the only way to read a reply back on the guest page.
 */
export const rsvps = sqliteTable(
	'rsvps',
	{
		id: text('id').primaryKey().notNull(),
		invitationId: text('invitation_id')
			.notNull()
			.references(() => invitations.id, { onDelete: 'cascade' }),
		phone: text('phone').notNull(),
		name: text('name').notNull(),
		events: text('events', { mode: 'json' }).$type<Record<string, number>>().notNull(),
		meal: text('meal'),
		message: text('message'),
		editTokenHash: text('edit_token_hash').notNull(),
		createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
		updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull()
	},
	(t) => ({
		phoneIdx: uniqueIndex('idx_rsvps_invitation_phone').on(t.invitationId, t.phone),
		updatedIdx: index('idx_rsvps_invitation_updated').on(t.invitationId, t.updatedAt)
	})
);

export type RsvpRow = typeof rsvps.$inferSelect;

/** The host's invitees. Replies stay separate and are matched by phone within the invitation. */
export const guests = sqliteTable(
	'guests',
	{
		id: text('id').primaryKey().notNull(),
		invitationId: text('invitation_id')
			.notNull()
			.references(() => invitations.id, { onDelete: 'cascade' }),
		name: text('name').notNull(),
		email: text('email'),
		phone: text('phone'),
		partySize: integer('party_size').notNull().default(1),
		group: text('group_name')
	},
	(t) => ({ invitationIdx: index('idx_guests_invitation').on(t.invitationId) })
);

/**
 * Apps registered for OAuth sign-in to the MCP server (dynamic client registration). `metadata`
 * is the normalized registration (redirect URIs, name…). Public clients only (PKCE, no secret).
 */
export const oauthClients = sqliteTable('oauth_clients', {
	id: text('id').primaryKey().notNull(),
	metadata: text('metadata', { mode: 'json' }).notNull().$type<Record<string, unknown>>(),
	createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull()
});

/** Single-use authorization codes (only a SHA-256 of the code is stored), valid for a minute. */
export const oauthCodes = sqliteTable('oauth_codes', {
	codeHash: text('code_hash').primaryKey().notNull(),
	clientId: text('client_id').notNull(),
	ownerId: text('owner_id')
		.notNull()
		.references(() => users.id, { onDelete: 'cascade' }),
	redirectUri: text('redirect_uri').notNull(),
	codeChallenge: text('code_challenge').notNull(),
	clientName: text('client_name').notNull(),
	expiresAt: integer('expires_at', { mode: 'timestamp_ms' }).notNull()
});

/**
 * An app a host connected by signing in. Its access and refresh tokens are authfn API keys tied
 * to the grant; `refreshKeyId` is the one current refresh token, swapped atomically on refresh.
 */
export const oauthGrants = sqliteTable(
	'oauth_grants',
	{
		id: text('id').primaryKey().notNull(),
		ownerId: text('owner_id')
			.notNull()
			.references(() => users.id, { onDelete: 'cascade' }),
		clientId: text('client_id').notNull(),
		clientName: text('client_name').notNull(),
		refreshKeyId: text('refresh_key_id').notNull(),
		accessKeyId: text('access_key_id').notNull(),
		createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
		refreshedAt: integer('refreshed_at', { mode: 'timestamp_ms' }).notNull()
	},
	(t) => ({ ownerIdx: index('idx_oauth_grants_owner').on(t.ownerId) })
);

export type OAuthGrantRow = typeof oauthGrants.$inferSelect;

/**
 * An agent's request that the host publish an invitation (agents can't publish themselves).
 * One open request per invitation; publishing or dismissing it removes it.
 */
export const publishRequests = sqliteTable('publish_requests', {
	invitationId: text('invitation_id')
		.primaryKey()
		.notNull()
		.references(() => invitations.id, { onDelete: 'cascade' }),
	/** Name of the agent token that asked (kept as text: the token may be revoked later). */
	agentName: text('agent_name').notNull(),
	note: text('note'),
	/** The draft version (updatedAt) the agent asked to publish. */
	draftVersion: integer('draft_version', { mode: 'timestamp_ms' }).notNull(),
	createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull()
});

export type PublishRequestRow = typeof publishRequests.$inferSelect;
