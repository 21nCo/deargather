import { index, integer, primaryKey, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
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
		/**
		 * Retention (src/lib/server/retention.ts): the removal deadline the host was last warned about.
		 * Removal waits until 30 days after a sent warning for the current deadline.
		 */
		retentionWarningFor: integer('retention_warning_for', { mode: 'timestamp_ms' }),
		/** When the warning email was accepted for sending; null until then. */
		retentionWarnedAt: integer('retention_warned_at', { mode: 'timestamp_ms' }),
		/** A pass that is sending the warning; a claim older than an hour can be taken over. */
		retentionWarningClaimedAt: integer('retention_warning_claimed_at', { mode: 'timestamp_ms' }),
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

/**
 * A host account being closed or closed (src/lib/server/account-closure.ts). The row outlives the
 * AuthFn user on purpose, so it has no foreign key: it holds the private export's index and its
 * deadline. `closedAt` is set once the export copy is complete, before anything is removed, and a
 * retried closure keeps it; `expiresAt` is 90 days later. Retention removes the row and its copy.
 */
export const accountClosures = sqliteTable(
	'account_closures',
	{
		id: text('id').primaryKey().notNull(),
		userId: text('user_id').notNull(),
		/** Lower-cased primary email: the former host proves control of it to retrieve the export. */
		email: text('email').notNull(),
		/** 'exporting' → 'exported' (copy complete, live data being removed) → 'closed' (AuthFn user deleted). */
		state: text('state', { enum: ['exporting', 'exported', 'closed'] }).notNull(),
		closedAt: integer('closed_at', { mode: 'timestamp_ms' }),
		expiresAt: integer('expires_at', { mode: 'timestamp_ms' }),
		/** One worker at a time (a closure attempt or cleanup) holds the closure until `leaseUntil`. */
		leaseId: text('lease_id'),
		leaseUntil: integer('lease_until', { mode: 'timestamp_ms' }),
		createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
		updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull()
	},
	(t) => ({
		userIdx: uniqueIndex('idx_account_closures_user').on(t.userId),
		emailIdx: index('idx_account_closures_email').on(t.email),
		expiresIdx: index('idx_account_closures_expires').on(t.expiresAt)
	})
);

export type AccountClosureRow = typeof accountClosures.$inferSelect;

/** One file of a closure's private export copy: its path inside the export and its storage key. */
export const accountClosureFiles = sqliteTable(
	'account_closure_files',
	{
		closureId: text('closure_id')
			.notNull()
			.references(() => accountClosures.id, { onDelete: 'cascade' }),
		path: text('path').notNull(),
		key: text('key').notNull(),
		bytes: integer('bytes').notNull()
	},
	(t) => ({ pk: primaryKey({ columns: [t.closureId, t.path] }) })
);

/** Emailed retrieval links for closed accounts. Only a hash of the secret is stored. */
export const accountClosureLinks = sqliteTable(
	'account_closure_links',
	{
		tokenHash: text('token_hash').primaryKey().notNull(),
		email: text('email').notNull(),
		expiresAt: integer('expires_at', { mode: 'timestamp_ms' }).notNull(),
		createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull()
	},
	(t) => ({ expiresIdx: index('idx_account_closure_links_expires').on(t.expiresAt) })
);

/**
 * When each host last signed in, for the two-year idle-account rule. AuthFn sessions and sign-in
 * codes are pruned after 30 days, so they can't answer it. Deleting the user (account closure) removes the row.
 */
export const hostActivity = sqliteTable('host_activity', {
	userId: text('user_id')
		.primaryKey()
		.notNull()
		.references(() => users.id, { onDelete: 'cascade' }),
	lastSignInAt: integer('last_sign_in_at', { mode: 'timestamp_ms' }).notNull()
});
