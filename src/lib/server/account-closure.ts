import { and, eq, gt, inArray, lte, or } from 'drizzle-orm';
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
import { deleteInvitation, isUniqueViolation } from './invitations.ts';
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

async function writeText(storage: StorageAdapter, key: string, body: string, contentType: string): Promise<number> {
	const bytes = new TextEncoder().encode(body);
	const sink = await storage.openUploadStream!({ key, contentType });
	const writer = sink.getWriter();
	await writer.write(bytes);
	await writer.close();
	return bytes.byteLength;
}

async function indexFile(db: Db, closureId: string, path: string, key: string, bytes: number) {
	await db.insert(accountClosureFiles).values({ closureId, path, key, bytes })
		.onConflictDoUpdate({ target: [accountClosureFiles.closureId, accountClosureFiles.path], set: { key, bytes } })
		.run();
}

async function exportInvitation(deps: ClosureDeps, storage: StorageAdapter, closure: AccountClosureRow, row: InvitationRow) {
	const { db, bucket } = deps;
	const base = `invitations/${row.id}/`;
	const put = async (path: string, body: string, type: string) => {
		const key = closurePrefix(closure.id) + path;
		await indexFile(db, closure.id, path, key, await writeText(storage, key, body, type));
	};
	const replies = await listRsvps(db, row.id, closure.userId);
	await put(`${base}invitation.json`, JSON.stringify(invitationRecord(row, replies), null, 2), 'application/json');
	const parsed = invitationContentSchema.safeParse(row.publishedContent ?? row.content);
	await put(`${base}rsvps.csv`, rsvpCsv(parsed.success ? parsed.data : row.content, replies), 'text/csv; charset=utf-8');

	// Original media. A retry skips files it already copied, so a large account makes progress.
	const copied = new Set((await db.select({ path: accountClosureFiles.path }).from(accountClosureFiles)
		.where(eq(accountClosureFiles.closureId, closure.id)).all()).map((f) => f.path));
	let cursor: string | undefined;
	do {
		const page = await bucket.list({ prefix: `inv/${row.id}/`, cursor, limit: 1000, include: ['customMetadata'] });
		for (const object of page.objects) {
			if (!matchesOwner(object, closure.userId, row.id)) continue;
			const path = `${base}media/${object.key.slice(object.key.lastIndexOf('/') + 1)}`;
			if (copied.has(path)) continue;
			const source = await bucket.get(object.key);
			if (!source) continue;
			const key = closurePrefix(closure.id) + path;
			await source.body.pipeTo(await storage.openUploadStream!({ key, contentType: contentTypeFor(object.key) }));
			await indexFile(db, closure.id, path, key, source.size);
		}
		cursor = page.truncated ? page.cursor : undefined;
	} while (cursor);
}

async function exportedInvitationIds(db: Db, closureId: string): Promise<Set<string>> {
	const rows = await db.select({ path: accountClosureFiles.path }).from(accountClosureFiles)
		.where(eq(accountClosureFiles.closureId, closureId)).all();
	return new Set(rows.flatMap((r) => /^invitations\/([^/]+)\/invitation\.json$/.exec(r.path)?.[1] ?? []));
}

async function findClosure(db: Db, userId: string) {
	return db.select().from(accountClosures).where(eq(accountClosures.userId, userId)).get();
}

async function startClosure(db: Db, userId: string, email: string, now: Date): Promise<AccountClosureRow> {
	const existing = await findClosure(db, userId);
	if (existing) {
		await db.update(accountClosures).set({ updatedAt: now }).where(eq(accountClosures.id, existing.id)).run();
		return { ...existing, updatedAt: now };
	}
	const row: AccountClosureRow = {
		id: crypto.randomUUID(), userId, email, state: 'exporting',
		closedAt: null, expiresAt: null, createdAt: now, updatedAt: now
	};
	try {
		await db.insert(accountClosures).values(row).run();
		return row;
	} catch (e) {
		// A second tab started the same closure: continue with that one.
		if (!isUniqueViolation(e)) throw e;
		const raced = await findClosure(db, userId);
		if (!raced) throw e;
		return raced;
	}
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
	// An earlier attempt that never finished and whose export has expired starts again from nothing.
	if (closure.state !== 'closed' && closure.expiresAt && closure.expiresAt.getTime() <= now.getTime()) {
		await removeClosure(deps, closure);
		closure = await startClosure(db, input.userId, email, now);
	}
	if (closure.state === 'closed') return closure;

	const storage = closureStorage(deps.bucket);
	const owned = await db.select().from(invitations).where(eq(invitations.ownerId, input.userId)).orderBy(invitations.id).all();

	if (closure.state === 'exporting') {
		const account = await exportedAccount(db, input.userId);
		if (!account) throw new Error('Account not found');
		for (const row of owned) await exportInvitation(deps, storage, closure, row);
		const closedAt = now;
		const expiresAt = new Date(now.getTime() + EXPORT_DAYS * DAY_MS);
		const accountKey = `${closurePrefix(closure.id)}account.json`;
		const body = JSON.stringify({
			version: 1,
			account,
			closedAt,
			availableUntil: expiresAt,
			invitations: owned.map(({ id, title }) => ({ id, title, data: `invitations/${id}/invitation.json` }))
		}, null, 2);
		await indexFile(db, closure.id, 'account.json', accountKey, await writeText(storage, accountKey, body, 'application/json'));
		// Only the first attempt to complete the copy sets the closure time.
		await db.update(accountClosures).set({ state: 'exported', closedAt, expiresAt, updatedAt: now })
			.where(and(eq(accountClosures.id, closure.id), eq(accountClosures.state, 'exporting'))).run();
		closure = (await findClosure(db, input.userId))!;
	} else {
		// A retry after the copy finished: invitations created since then are copied before removal.
		const done = await exportedInvitationIds(db, closure.id);
		for (const row of owned) if (!done.has(row.id)) await exportInvitation(deps, storage, closure, row);
	}

	for (const row of owned) {
		await deleteInvitationMedia(deps.bucket, deps.d1, row.id);
		await deleteInvitation(db, row.id, input.userId);
	}
	return closure;
}

/** AuthFn deleted the user: the closure is final. */
export async function completeClosure(db: Db, userId: string, now = new Date()): Promise<AccountClosureRow | undefined> {
	await db.update(accountClosures).set({ state: 'closed', updatedAt: now })
		.where(and(eq(accountClosures.userId, userId), eq(accountClosures.state, 'exported'))).run();
	const closure = await findClosure(db, userId);
	return closure?.state === 'closed' ? closure : undefined;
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
		? await db.select().from(accountClosureFiles).where(inArray(accountClosureFiles.closureId, closures.map((c) => c.id)))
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
			eq(accountClosures.email, link.email),
			retrievable(now)
		)).get();
	if (!file) return undefined;
	const body = await closureStorage(deps.bucket).openDownloadStream!({ key: file.key });
	return { body, bytes: file.bytes, contentType: exportContentType(path) };
}

// --- Cleanup -------------------------------------------------------------------------------------

async function removeClosure(deps: Pick<ClosureDeps, 'db' | 'bucket'>, closure: Pick<AccountClosureRow, 'id'>, limit = Infinity): Promise<{ files: number; done: boolean }> {
	const { db } = deps;
	const storage = closureStorage(deps.bucket);
	let files = 0;
	while (files < limit) {
		const batch = await db.select({ path: accountClosureFiles.path, key: accountClosureFiles.key }).from(accountClosureFiles)
			.where(eq(accountClosureFiles.closureId, closure.id)).limit(Math.min(100, limit - files)).all();
		if (!batch.length) {
			await db.delete(accountClosures).where(eq(accountClosures.id, closure.id)).run();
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
	const due = await db.select({ id: accountClosures.id }).from(accountClosures).where(or(
		lte(accountClosures.expiresAt, now),
		and(eq(accountClosures.state, 'exporting'), lte(accountClosures.updatedAt, new Date(now.getTime() - ABANDONED_EXPORT_MS)))
	)).orderBy(accountClosures.expiresAt).limit(50).all();
	let files = 0;
	let closures = 0;
	let hasMore = due.length === 50;
	for (const closure of due) {
		const result = await removeClosure(deps, closure, limit - files);
		files += result.files;
		if (result.done) closures++;
		else {
			hasMore = true;
			break;
		}
	}
	return { closures, files, links: links.length, hasMore };
}
