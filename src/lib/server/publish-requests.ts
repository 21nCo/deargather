import { and, eq, inArray, lte } from 'drizzle-orm';
import type { Db } from './db/client.ts';
import { invitations, publishRequests, type PublishRequestRow } from './db/app-schema.ts';

/**
 * Record an agent's request to publish (replacing any earlier one for the same invitation).
 * Returns whether this is a new request, so the host is emailed once, not on every repeat.
 */
export async function requestPublish(
	db: Db,
	invitationId: string,
	agentName: string,
	note: string | null,
	draftVersion: Date,
	now = new Date()
): Promise<{ isNew: boolean }> {
	// Insert first: only the caller whose insert lands gets isNew, even when requests arrive together.
	// If a request exists, update it; if it was removed in between (the host published or dismissed
	// it), the update finds nothing and the insert runs again.
	for (let attempt = 0; attempt < 3; attempt++) {
		const inserted = await db
			.insert(publishRequests)
			.values({ invitationId, agentName, note, draftVersion, createdAt: now })
			.onConflictDoNothing()
			.returning({ id: publishRequests.invitationId });
		if (inserted.length) return { isNew: true };
		const updated = await db
			.update(publishRequests)
			.set({ agentName, note, draftVersion, createdAt: now })
			.where(eq(publishRequests.invitationId, invitationId))
			.returning({ id: publishRequests.invitationId });
		if (updated.length) return { isNew: false };
	}
	throw new Error('Could not record the publish request');
}

export function getPublishRequest(db: Db, invitationId: string): Promise<PublishRequestRow | undefined> {
	return db.select().from(publishRequests).where(eq(publishRequests.invitationId, invitationId)).get();
}

/** Open requests for a host's invitations (for the invitation list). */
export async function publishRequestsFor(db: Db, ownerId: string, invitationIds: string[]): Promise<Set<string>> {
	const found = new Set<string>();
	// D1 binds at most 100 parameters per statement.
	for (let i = 0; i < invitationIds.length; i += 90) {
		const rows = await db
			.select({ id: publishRequests.invitationId })
			.from(publishRequests)
			.innerJoin(invitations, eq(invitations.id, publishRequests.invitationId))
			.where(and(eq(invitations.ownerId, ownerId), inArray(publishRequests.invitationId, invitationIds.slice(i, i + 90))))
			.all();
		for (const r of rows) found.add(r.id);
	}
	return found;
}

/**
 * Remove the request (after the host publishes or dismisses it). With `publishedVersion`, only a
 * request for that draft version or an older one is removed, so a request made for a newer draft
 * right after publishing survives. Callers check ownership.
 */
export async function clearPublishRequest(db: Db, invitationId: string, publishedVersion?: Date): Promise<void> {
	await db
		.delete(publishRequests)
		.where(
			and(
				eq(publishRequests.invitationId, invitationId),
				publishedVersion ? lte(publishRequests.draftVersion, publishedVersion) : undefined
			)
		);
}
