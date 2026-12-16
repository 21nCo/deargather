import { and, eq, gt, gte, inArray, isNull, like, lte, ne, notExists, or, sql, type SQL } from 'drizzle-orm';
import { eraseOAuthUserData } from '@authfn/oauth-provider';
import { createR2StorageAdapter, type R2BucketBinding } from '@superfunctions/storage-r2';
import {
	accountClosureFiles,
	accountClosureLinks,
	accountClosures,
	invitations,
	type AccountClosureRow,
	type InvitationRow
} from './db/app-schema.ts';
import type { Db } from './db/client.ts';
import { exportedAccount, invitationRecord, matchesOwner } from './host-export.ts';
import { users } from './db/generated/authfn-schema.ts';
import { isUniqueViolation } from './invitations.ts';
import { leftForLater } from './left-for-later.ts';
import { oauthStore } from './oauth.ts';
import { contentTypeFor, deleteInvitationMedia } from './media.ts';
import { listRsvps, rsvpCsv } from './rsvps.ts';
import { invitationContentSchema } from '#lib/invitation/schema.ts';

/*
 * Account closure (DGR-9) with the private 90-day export (DGR-51).
 *
 * AuthFn owns the account deletion itself (DELETE /auth/account): it removes the user, sessions,
 * sign-in codes and API keys, and @authfn/oauth-provider erases the user's OAuth connections.
 * DearGather's `beforeAccountDelete` hook (src/lib/server/auth.ts) runs `prepareClosure` first:
 *
 *   1. record the closure ('exporting'), or reuse the one a failed attempt left;
 *   2. copy the account record, every invitation's settings and RSVPs, and its original media into
 *      private storage under closure/<id>/, indexed in account_closure_files;
 *   3. set the authoritative closure time and the 90-day deadline ('exported'); a retry keeps both;
 *   4. remove each invitation's media and the invitation (RSVPs, guests and publish requests cascade).
 *
 * If any step throws, AuthFn does not delete the account: the host is still signed in and can
 * try again, and nothing was removed that the export does not hold. `afterAccountDelete` marks the
 * closure 'closed' and emails a retrieval link. A former host proves control of the email address
 * to open the export (emailed link → path-scoped cookie); no AuthFn session is involved.
 * Downloads stop at the deadline, even if cleanup runs late, and `purgeClosures` removes the copy.
 */

export const EXPORT_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;
/** How long an emailed retrieval link works. */
export const LINK_TTL_MS = DAY_MS;
/** A closure that never finished its export is removed after this long without a retry. */
export const ABANDONED_EXPORT_MS = 7 * DAY_MS;
export const CLOSURE_COOKIE = 'dg.closure';

export interface ClosureDeps {
	db: Db;
	d1: D1Database;
	bucket: R2Bucket;
}

type StorageAdapter = ReturnType<typeof createR2StorageAdapter>;

/** The private export copy is written and read through Superfunctions storage (Workers R2 binding). */
export function closureStorage(bucket: R2Bucket): StorageAdapter {
	return createR2StorageAdapter({ binding: bucket as unknown as R2BucketBinding });
}

export const normalizeEmail = (email: string) => email.trim().toLowerCase();

const closurePrefix = (closureId: string) => `closure/${closureId}/`;

const exportContentType = (path: string) =>
	path.endsWith('.json') ? 'application/json' : path.endsWith('.csv') ? 'text/csv; charset=utf-8' : contentTypeFor(path);

/** A closure attempt holds the closure this long; a crashed attempt's hold lapses after it. */
const LEASE_MS = 10 * 60 * 1000;
/** Cleanup never releases its claim (it deletes the closure); a crashed cleanup's claim lapses after this. */
const PURGE_LEASE_MS = 60 * 60 * 1000;
/** An index row is written before its upload with this size, and gets its real size once stored. */
const PENDING = -1;

/** Another closure attempt (or cleanup) is working on this closure right now. */
export class ClosureBusyError extends Error {
	constructor() {
		super('Account closure is already in progress. Try again in a few minutes.');
	}
}

async function indexFile(db: Db, closureId: string, path: string, key: string, bytes: number) {
	await db.insert(accountClosureFiles).values({ closureId, path, key, bytes })
		.onConflictDoUpdate({ target: [accountClosureFiles.closureId, accountClosureFiles.path], set: { key, bytes } })
		.run();
}

/**
 * Store one export file. The index row comes first, so cleanup always knows the key even if the
 * Worker stops mid-upload; it is marked complete only once the object is stored.
 */
async function putFile(db: Db, storage: StorageAdapter, closureId: string, path: string, contentType: string, body: ReadableStream | string, size?: number) {
	const key = closurePrefix(closureId) + path;
	// A rewrite of a completed file keeps it listed: R2 replaces the object only once the upload succeeds.
	await db.insert(accountClosureFiles).values({ closureId, path, key, bytes: PENDING }).onConflictDoNothing().run();
	const sink = await storage.openUploadStream!({ key, contentType });
	let bytes = size ?? 0;
	if (typeof body === 'string') {
		const encoded = new TextEncoder().encode(body);
		const writer = sink.getWriter();
		await writer.write(encoded);
		await writer.close();
		bytes = encoded.byteLength;
	} else {
		await body.pipeTo(sink);
	}
	await indexFile(db, closureId, path, key, bytes);
}

/** What the copy of an invitation was taken from; removal goes ahead only if nothing changed since. */
interface Snapshot {
	row: InvitationRow;
	replies: number;
	/** Sum of the replies' update times: any added, edited or removed reply changes it or the count. */
	replyStamps: number;
}

/**
 * Copy one invitation: media first (skipping files a previous attempt stored), then the RSVP CSV,
 * then invitation.json last, so a stored invitation.json means the whole invitation was copied.
 */
async function exportInvitation(deps: ClosureDeps, storage: StorageAdapter, closure: AccountClosureRow, row: InvitationRow, lease: string): Promise<Snapshot> {
	const { db, bucket } = deps;
	await keepLease(db, closure.id, lease);
	const base = `invitations/${row.id}/`;
	const stored = new Set((await db.select({ path: accountClosureFiles.path }).from(accountClosureFiles)
		.where(and(eq(accountClosureFiles.closureId, closure.id), gte(accountClosureFiles.bytes, 0))).all()).map((f) => f.path));
	let cursor: string | undefined;
	do {
		const page = await bucket.list({ prefix: `inv/${row.id}/`, cursor, limit: 1000, include: ['customMetadata'] });
		for (const object of page.objects) {
			if (!matchesOwner(object, closure.userId, row.id)) continue;
			const path = `${base}media/${object.key.slice(object.key.lastIndexOf('/') + 1)}`;
			if (stored.has(path)) continue;
			const source = await bucket.get(object.key);
			if (!source) continue;
			await putFile(db, storage, closure.id, path, contentTypeFor(object.key), source.body, source.size);
		}
		cursor = page.truncated ? page.cursor : undefined;
	} while (cursor);

	const replies = await listRsvps(db, row.id, closure.userId);
	const parsed = invitationContentSchema.safeParse(row.publishedContent ?? row.content);
	await putFile(db, storage, closure.id, `${base}rsvps.csv`, 'text/csv; charset=utf-8', rsvpCsv(parsed.success ? parsed.data : row.content, replies));
	await putFile(db, storage, closure.id, `${base}invitation.json`, 'application/json', JSON.stringify(invitationRecord(row, replies), null, 2));
	return { row, replies: replies.length, replyStamps: replies.reduce((sum, r) => sum + r.updatedAt.getTime(), 0) };
}

/**
 * Delete the invitation only if it is exactly what was copied: same draft and live versions and link, and
 * no reply added, changed or removed since (a guest can answer during the copy). One statement,
 * so nothing can slip in between the check and the delete. Its files go after the row.
 */
async function removeCopiedInvitation(deps: ClosureDeps, snapshot: Snapshot): Promise<boolean> {
	const { row } = snapshot;
	const removed = await deps.d1.prepare(
		`DELETE FROM invitations WHERE id = ?1 AND owner_id = ?2 AND updated_at = ?3
		   AND published_at IS ?4 AND published_version IS ?5 AND slug = ?8
		   AND (SELECT COUNT(*) FROM rsvps WHERE invitation_id = ?1) = ?6
		   AND COALESCE((SELECT SUM(updated_at) FROM rsvps WHERE invitation_id = ?1), 0) = ?7
		 RETURNING id`
	).bind(
		row.id, row.ownerId, row.updatedAt.getTime(),
		row.publishedAt?.getTime() ?? null, row.publishedVersion?.getTime() ?? null,
		snapshot.replies, snapshot.replyStamps, row.slug
	).first();
	if (!removed) return false;
	await deleteInvitationMedia(deps.bucket, deps.d1, row.id);
	return true;
}

async function findClosure(db: Db, userId: string) {
	return db.select().from(accountClosures).where(eq(accountClosures.userId, userId)).get();
}

async function startClosure(db: Db, userId: string, email: string, now: Date): Promise<AccountClosureRow> {
	const existing = await findClosure(db, userId);
	if (existing) return existing;
	const row: AccountClosureRow = {
		id: crypto.randomUUID(), userId, email, state: 'exporting',
		closedAt: null, expiresAt: null, leaseId: null, leaseUntil: null, createdAt: now, updatedAt: now
	};
	try {
		await db.insert(accountClosures).values(row).run();
		return row;
	} catch (e) {
		// A second tab started the same closure: continue with that one (the lease decides who works).
		if (!isUniqueViolation(e)) throw e;
		const raced = await findClosure(db, userId);
		if (!raced) throw e;
		return raced;
	}
}

/** Take the closure's lease if it is free (and `when` still holds); returns the lease id. */
async function takeLease(db: Db, closureId: string, now: Date, ms: number, when?: SQL, purge = false): Promise<string | undefined> {
	const leaseId = `${purge ? 'purge:' : ''}${crypto.randomUUID()}`;
	const free = or(isNull(accountClosures.leaseUntil), lte(accountClosures.leaseUntil, now));
	const taken = await db.update(accountClosures)
		// Cleanup doesn't count as activity, and may continue a closure an earlier cleanup pass claimed.
		.set({ leaseId, leaseUntil: new Date(now.getTime() + ms), ...(purge ? {} : { updatedAt: now }) })
		.where(and(eq(accountClosures.id, closureId), purge ? or(free, like(accountClosures.leaseId, 'purge:%')) : free, when))
		.returning({ id: accountClosures.id });
	return taken.length ? leaseId : undefined;
}

/** Renew the lease if this attempt still holds it; otherwise stop before writing or deleting anything more. */
async function keepLease(db: Db, closureId: string, leaseId: string) {
	const now = new Date();
	const kept = await db.update(accountClosures).set({ leaseUntil: new Date(now.getTime() + LEASE_MS) })
		.where(and(eq(accountClosures.id, closureId), eq(accountClosures.leaseId, leaseId), gt(accountClosures.leaseUntil, now)))
		.returning({ id: accountClosures.id });
	if (!kept.length) throw new ClosureBusyError();
}

async function releaseLease(db: Db, closureId: string, leaseId: string) {
	await db.update(accountClosures).set({ leaseId: null, leaseUntil: null })
		.where(and(eq(accountClosures.id, closureId), eq(accountClosures.leaseId, leaseId))).run();
}

async function copiedInvitationIds(db: Db, closureId: string): Promise<string[]> {
	const files = await db.select({ path: accountClosureFiles.path }).from(accountClosureFiles)
		.where(and(eq(accountClosureFiles.closureId, closureId), gte(accountClosureFiles.bytes, 0))).orderBy(accountClosureFiles.path).all();
	return files.flatMap((f) => /^invitations\/([^/]+)\/invitation\.json$/.exec(f.path)?.[1] ?? []);
}

/** account.json: the account record, the deadline, and every invitation copied so far. */
async function writeManifest(deps: ClosureDeps, storage: StorageAdapter, closure: AccountClosureRow, closedAt: Date, expiresAt: Date) {
	const account = await exportedAccount(deps.db, closure.userId);
	if (!account) throw new Error('Account not found');
	const copied = await copiedInvitationIds(deps.db, closure.id);
	const body = JSON.stringify({
		version: 1,
		account,
		closedAt,
		availableUntil: expiresAt,
		invitations: copied.map((id) => ({ id, data: `invitations/${id}/invitation.json` }))
	}, null, 2);
	await putFile(deps.db, storage, closure.id, 'account.json', 'application/json', body);
}

/**
 * Copy the account's data to its private export and remove the live invitations. Runs before AuthFn
 * deletes the account; throws (so the deletion is abandoned) if anything fails. Safe to repeat.
 */
export async function prepareClosure(
	deps: ClosureDeps,
	input: { userId: string; email: string | undefined },
	now = new Date()
): Promise<AccountClosureRow> {
	const { db } = deps;
	if (!input.email) throw new Error('The account has no email address to verify a later export download');
	const email = normalizeEmail(input.email);

	let closure = await startClosure(db, input.userId, email, now);
	let lease = await takeLease(db, closure.id, now, LEASE_MS);
	if (!lease) throw new ClosureBusyError();
	try {
		// Read it again under the lease: an attempt that finished meanwhile may have set the deadline.
		closure = (await findClosure(db, input.userId)) ?? closure;
		// An earlier attempt that never finished and whose export has expired starts again from nothing.
		if (closure.state !== 'closed' && closure.expiresAt && closure.expiresAt.getTime() <= now.getTime()) {
			await removeClosure(deps, closure);
			closure = await startClosure(db, input.userId, email, now);
			lease = await takeLease(db, closure.id, now, LEASE_MS);
			if (!lease) throw new ClosureBusyError();
			closure = (await findClosure(db, input.userId)) ?? closure;
		}
		if (closure.state === 'closed') return closure;

		// Every invitation that will be removed is copied in this attempt, so the copy matches what is removed.
		const storage = closureStorage(deps.bucket);
		const owned = await db.select().from(invitations).where(eq(invitations.ownerId, input.userId)).orderBy(invitations.id).all();
		const snapshots: Snapshot[] = [];
		for (const row of owned) snapshots.push(await exportInvitation(deps, storage, closure, row, lease));

		await keepLease(db, closure.id, lease);
		const closedAt = closure.closedAt ?? now;
		const expiresAt = closure.expiresAt ?? new Date(now.getTime() + EXPORT_DAYS * DAY_MS);
		await writeManifest(deps, storage, closure, closedAt, expiresAt);
		if (closure.state === 'exporting') {
			// Only the first attempt to complete the copy sets the closure time.
			await db.update(accountClosures).set({ state: 'exported', closedAt, expiresAt, updatedAt: now })
				.where(and(eq(accountClosures.id, closure.id), eq(accountClosures.state, 'exporting'))).run();
			closure = (await findClosure(db, input.userId))!;
		}

		for (let snapshot of snapshots) {
			await keepLease(db, closure.id, lease);
			// Changed during the copy (a new reply, an edit): copy it again, a few times at most.
			for (let attempt = 0; !(await removeCopiedInvitation(deps, snapshot)); attempt++) {
				const current = await db.select().from(invitations).where(eq(invitations.id, snapshot.row.id)).get();
				if (!current) break;
				if (attempt >= 2) throw new Error('An invitation kept changing during account closure. Try again.');
				snapshot = await exportInvitation(deps, storage, closure, current, lease);
			}
		}
		await keepLease(db, closure.id, lease);
		// Files of invitations an earlier attempt removed, if removing their files failed then.
		const manifestIds = await copiedInvitationIds(db, closure.id);
		for (const id of manifestIds) if (!owned.some((row) => row.id === id)) await deleteInvitationMedia(deps.bucket, deps.d1, id);
		await writeManifest(deps, storage, closure, closedAt, expiresAt);
		return closure;
	} finally {
		if (lease) await releaseLease(db, closure.id, lease);
	}
}

/** The closure's email address, for the closing email (AuthFn has deleted the user by then). */
export async function closureFor(db: Db, userId: string) {
	return findClosure(db, userId);
}

/**
 * AuthFn deleted the user: erase the user's OAuth provider data again (the provider's own sweep
 * only reports failures), then mark the closure final. If erasure fails the closure stays
 * 'exported' and `finishClosures` retries it.
 */
export async function completeClosure(db: Db, userId: string, now = new Date()): Promise<boolean> {
	await eraseOAuthUserData(oauthStore(db), userId);
	// A bare retry record (its export already removed at the deadline) has nothing left to keep.
	// Never while cleanup holds the closure: it decides at its own final write whether a record stays.
	const free = or(isNull(accountClosures.leaseUntil), lte(accountClosures.leaseUntil, now));
	const bare = await db.delete(accountClosures).where(and(eq(accountClosures.userId, userId), eq(accountClosures.email, ''), free))
		.returning({ id: accountClosures.id });
	const marked = await db.update(accountClosures).set({ state: 'closed', updatedAt: now })
		.where(and(eq(accountClosures.userId, userId), eq(accountClosures.state, 'exported'), free))
		.returning({ id: accountClosures.id });
	return bare.length + marked.length > 0;
}

/** Retry `completeClosure` for closures whose account is gone but that were never marked final. */
export async function finishClosures(db: Db, now = new Date(), limit = 50): Promise<{ finished: number; hasMore: boolean }> {
	const pending = await db.select({ userId: accountClosures.userId }).from(accountClosures).where(and(
		eq(accountClosures.state, 'exported'),
		or(isNull(accountClosures.leaseUntil), lte(accountClosures.leaseUntil, now)),
		notExists(db.select({ id: users.id }).from(users).where(eq(users.id, accountClosures.userId)))
	)).limit(limit).all();
	let finished = 0;
	for (const { userId } of pending) {
		// One account that keeps failing must not hold up the others (or the cleanup after this).
		try {
			if (await completeClosure(db, userId, now)) finished++;
		} catch (error) {
			// Out of queries for this run (the scheduled retention run's limit): stop, a later pass retries.
			if (leftForLater(error)) throw error;
			console.error(`account closure: OAuth erasure retry failed for a closed account`, error);
		}
	}
	return { finished, hasMore: pending.length === limit };
}

// --- Retrieval ---------------------------------------------------------------------------------

async function sha256(value: string): Promise<string> {
	const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
	return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function newToken(): string {
	const bytes = crypto.getRandomValues(new Uint8Array(32));
	return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

const TOKEN = /^[A-Za-z0-9_-]{43}$/;

/**
 * A closure whose copy is complete ('exported' or 'closed') and not yet expired can be downloaded.
 * 'exported' is included so a closure whose final bookkeeping failed after AuthFn deleted the
 * user is still retrievable; the export holds only that email's own data either way.
 */
const retrievable = (now: Date) => and(
	inArray(accountClosures.state, ['exported', 'closed']),
	gt(accountClosures.expiresAt, now)
);

/** Closures for this email whose export is still available. */
function liveClosures(db: Db, email: string, now: Date) {
	return db.select().from(accountClosures).where(and(eq(accountClosures.email, email), retrievable(now)))
		.orderBy(accountClosures.closedAt).all();
}

/**
 * Create a retrieval link for an email address that has a closed account with an available export.
 * Returns undefined when there is none (callers answer the same either way).
 */
export async function createRetrievalLink(db: Db, email: string, now = new Date()) {
	const normalized = normalizeEmail(email);
	const closures = await liveClosures(db, normalized, now);
	if (!closures.length) return undefined;
	const exportExpiresAt = new Date(Math.max(...closures.map((c) => c.expiresAt!.getTime())));
	const expiresAt = new Date(Math.min(now.getTime() + LINK_TTL_MS, exportExpiresAt.getTime()));
	const token = newToken();
	await db.insert(accountClosureLinks).values({ tokenHash: await sha256(token), email: normalized, expiresAt, createdAt: now }).run();
	return { token, email: normalized, expiresAt, exportExpiresAt };
}

/** The verified email for a retrieval token, while the link works. */
export async function verifyRetrievalToken(db: Db, token: string | undefined, now = new Date()) {
	if (!token || !TOKEN.test(token)) return undefined;
	const link = await db.select().from(accountClosureLinks).where(and(
		eq(accountClosureLinks.tokenHash, await sha256(token)),
		gt(accountClosureLinks.expiresAt, now)
	)).get();
	return link ? { email: link.email, expiresAt: link.expiresAt } : undefined;
}

/** The closures and files a verified retrieval token may download. */
export async function retrievableExports(db: Db, token: string | undefined, now = new Date()) {
	const link = await verifyRetrievalToken(db, token, now);
	if (!link) return undefined;
	const closures = await liveClosures(db, link.email, now);
	const files = closures.length
		? await db.select().from(accountClosureFiles)
			.where(and(inArray(accountClosureFiles.closureId, closures.map((c) => c.id)), gte(accountClosureFiles.bytes, 0)))
			.orderBy(accountClosureFiles.path).all()
		: [];
	return {
		email: link.email,
		linkExpiresAt: link.expiresAt,
		closures: closures.map((c) => ({
			id: c.id,
			closedAt: c.closedAt!,
			expiresAt: c.expiresAt!,
			files: files.filter((f) => f.closureId === c.id).map(({ path, bytes }) => ({ path, bytes }))
		}))
	};
}

/** Stream one export file, if the token's email owns that closure and it has not expired. */
export async function openExportFile(deps: Pick<ClosureDeps, 'db' | 'bucket'>, token: string | undefined, closureId: string, path: string, now = new Date()) {
	const link = await verifyRetrievalToken(deps.db, token, now);
	if (!link) return undefined;
	const file = await deps.db.select({ key: accountClosureFiles.key, bytes: accountClosureFiles.bytes })
		.from(accountClosureFiles)
		.innerJoin(accountClosures, eq(accountClosures.id, accountClosureFiles.closureId))
		.where(and(
			eq(accountClosureFiles.closureId, closureId),
			eq(accountClosureFiles.path, path),
			gte(accountClosureFiles.bytes, 0),
			eq(accountClosures.email, link.email),
			retrievable(now)
		)).get();
	if (!file) return undefined;
	try {
		const body = await closureStorage(deps.bucket).openDownloadStream!({ key: file.key });
		return { body, bytes: file.bytes, contentType: exportContentType(path) };
	} catch (error) {
		// Cleanup removed it between the lookup and the read (at the deadline).
		if ((error as { code?: unknown }).code === 'STORAGE_NOT_FOUND') return undefined;
		throw error;
	}
}

// --- Cleanup -------------------------------------------------------------------------------------

async function removeClosure(
	deps: Pick<ClosureDeps, 'db' | 'bucket'>,
	closure: Pick<AccountClosureRow, 'id'>,
	limit = Infinity,
	keepRetryRecord = false
): Promise<{ files: number; done: boolean }> {
	const { db } = deps;
	const storage = closureStorage(deps.bucket);
	let files = 0;
	while (files < limit) {
		const batch = await db.select({ path: accountClosureFiles.path, key: accountClosureFiles.key }).from(accountClosureFiles)
			.where(eq(accountClosureFiles.closureId, closure.id)).limit(Math.min(50, limit - files)).all();
		if (!batch.length) {
			if (keepRetryRecord) {
				// Only what finishClosures needs to retry the OAuth erasure: no email, no deadline, no files.
				// If the erasure finished meanwhile (the row is no longer 'exported'), nothing is kept.
				await db.update(accountClosures).set({ email: '', expiresAt: null, leaseId: null, leaseUntil: null })
					.where(and(eq(accountClosures.id, closure.id), eq(accountClosures.state, 'exported'))).run();
				await db.delete(accountClosures).where(and(eq(accountClosures.id, closure.id), ne(accountClosures.state, 'exported'))).run();
			} else {
				await db.delete(accountClosures).where(eq(accountClosures.id, closure.id)).run();
			}
			return { files, done: true };
		}
		// Storage first, then the index row: an interrupted run leaves rows the next run finishes.
		for (const file of batch) await storage.deleteObject({ key: file.key });
		await db.delete(accountClosureFiles).where(and(
			eq(accountClosureFiles.closureId, closure.id),
			inArray(accountClosureFiles.path, batch.map((f) => f.path))
		)).run();
		files += batch.length;
	}
	return { files, done: false };
}

/**
 * Remove expired closure exports (at or after their deadline), exports abandoned before they were
 * complete, and expired retrieval links. Bounded by `limit` files per call; `hasMore` says to call again.
 */
export async function purgeClosures(deps: Pick<ClosureDeps, 'db' | 'bucket'>, now = new Date(), limit = 500) {
	const { db } = deps;
	const links = await db.delete(accountClosureLinks).where(lte(accountClosureLinks.expiresAt, now))
		.returning({ tokenHash: accountClosureLinks.tokenHash });
	const isDue = and(
		or(
			lte(accountClosures.expiresAt, now),
			and(eq(accountClosures.state, 'exporting'), lte(accountClosures.updatedAt, new Date(now.getTime() - ABANDONED_EXPORT_MS)))
		)
	);
	// A closure whose account is gone but whose OAuth erasure still has to be retried (finishClosures)
	// loses its files and email at the deadline like any other, but keeps a bare record for the retry.
	const pendingErasure = and(eq(accountClosures.state, 'exported'), notExists(db.select({ id: users.id }).from(users).where(eq(users.id, accountClosures.userId))));
	const due = await db.select({ id: accountClosures.id, pendingErasure: sql<number>`${pendingErasure}` }).from(accountClosures).where(isDue)
		.orderBy(accountClosures.expiresAt).limit(50).all();
	let files = 0;
	let closures = 0;
	let hasMore = due.length === 50;
	for (const closure of due) {
		// Claim it, re-checking that it is still due: a closure attempt that just started holds the
		// lease (and refreshed updatedAt), and a closure attempt can't start while cleanup holds it.
		if (!(await takeLease(db, closure.id, now, PURGE_LEASE_MS, isDue, true))) continue;
		const result = await removeClosure(deps, closure, limit - files, Boolean(closure.pendingErasure));
		files += result.files;
		if (result.done) closures++;
		else {
			hasMore = true;
			break;
		}
	}
	return { closures, files, links: links.length, hasMore };
}
