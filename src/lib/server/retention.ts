import { and, eq, gt, inArray, isNull, notExists, sql } from 'drizzle-orm';
import type { AuthFnServer } from 'authfn';
import { finishClosures, purgeClosures } from './account-closure.ts';
import { hostActivity, invitations, mediaFiles, type InvitationRow } from './db/app-schema.ts';
import type { Db } from './db/client.ts';
import { users } from './db/generated/authfn-schema.ts';
import { sweep } from './limits.ts';
import type { MailEnv } from './mail.ts';
import { sendRetentionWarningEmail } from './mail.ts';
import { deleteInvitationMedia, mediaPath, reclaimUnusedMedia, referencedMedia } from './media.ts';
import { invitationRetention, pruneExpiredRsvps, RETENTION_POLICY } from './retention-policy.ts';

/*
 * Retention enforcement (DGR-11), as the privacy notice states it:
 *
 *   - RSVPs: removed 180 days after the invitation's last event (pruneExpiredRsvps).
 *   - Invitations and their photos: removed one year after the last event, after an emailed
 *     warning. Removal waits until 30 days after the warning for the current deadline, so a late
 *     run or a reschedule never shortens the notice.
 *   - Unused uploads: removed 30 days after upload.
 *   - Sign-in codes and sessions: records older than 30 days that have expired (AuthFn's
 *     pruneExpiredAuthRecords).
 *   - Closed-account exports: removed at their 90-day deadline (purgeClosures).
 *
 * `runRetention` does one bounded pass. Every step is safe to repeat and to run concurrently with
 * itself: each delete re-checks the condition it acted on. A daily Cron Trigger runs it
 * (src/lib/server/scheduled.ts).
 *
 * Idle host accounts (two years without a sign-in) are not removed yet: `host_activity` records
 * sign-ins from this release on, and no account can reach two years idle before December 2028.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

/** The step that reads a page of invitation ids; when it fails, `next` stays where the pass started. */
export const PAGE_LOOKUP_STEP = 'invitation page lookup';

/**
 * Thrown by a dependency to stop work without it counting as a failure: the step is left for a later
 * pass (`hasMore`). The scheduled run's D1 query limit uses it (src/lib/server/scheduled.ts).
 */
export class LeftForLaterError extends Error {
	override name = 'LeftForLaterError';
}

/** True when `error`, or an error it wraps (Drizzle and the database adapters keep the original as `cause`), is a LeftForLaterError. */
export function leftForLater(error: unknown): boolean {
	for (let e = error, depth = 0; e instanceof Error && depth < 10; e = e.cause, depth++) {
		if (e instanceof LeftForLaterError) return true;
	}
	return false;
}

export interface RetentionDeps {
	db: Db;
	d1: D1Database;
	bucket: R2Bucket;
	auth: Pick<AuthFnServer, 'pruneExpiredAuthRecords'>;
	mail: MailEnv & { PUBLIC_ORIGIN: string };
}

export interface RetentionOptions {
	now?: Date;
	/** Invitations examined in this pass (ordered by id, default 50); continue from `next`. */
	invitations?: number;
	after?: string;
	/** Batch size (default 50): auth records per kind; twice this many closure files; at most 20 orphaned invitations. */
	limit?: number;
}

export interface RetentionReport {
	invitationsChecked: number;
	rsvpsRemoved: number;
	warningsSent: number;
	warningsFailed: number;
	invitationsRemoved: number;
	unusedMediaRemoved: number;
	orphanedMediaInvitations: number;
	authRecordsRemoved: number;
	closuresFinished: number;
	closureFilesRemoved: number;
	closuresRemoved: number;
	closureLinksRemoved: number;
	/** Steps that failed this pass (logged); the rest of the pass still ran. */
	failures: string[];
	/** Steps and warnings stopped by a LeftForLaterError; a later pass does them. */
	leftForLater: number;
	/** Continue the invitation scan after this id; undefined when the scan reached the end. */
	next?: string;
	/** True when some step stopped at its limit and another pass would do more. */
	hasMore: boolean;
}

/** The time an invitation may be removed: never before 30 days after the warning for this deadline. */
export function removalTime(row: Pick<InvitationRow, 'retentionWarningFor' | 'retentionWarnedAt'>, invitationAt: number): number | null {
	if (row.retentionWarningFor?.getTime() !== invitationAt || !row.retentionWarnedAt) return null;
	return Math.max(invitationAt, row.retentionWarnedAt.getTime() + RETENTION_POLICY.invitationWarningDays * DAY_MS);
}

const sameValue = (column: Parameters<typeof eq>[0], value: Date | null) => (value ? eq(column, value) : isNull(column));

/** The same draft and live snapshot that was checked, so a host's edit since then wins. */
function unchanged(row: InvitationRow) {
	return and(
		eq(invitations.id, row.id),
		eq(invitations.updatedAt, row.updatedAt),
		row.publishedAt ? eq(invitations.publishedAt, row.publishedAt) : isNull(invitations.publishedAt),
		row.publishedVersion ? eq(invitations.publishedVersion, row.publishedVersion) : isNull(invitations.publishedVersion)
	);
}

/** A claim this old belongs to a pass that stopped before it could finish sending. */
const CLAIM_TIMEOUT_MS = 60 * 60 * 1000;

async function warn(deps: RetentionDeps, row: InvitationRow, invitationAt: number, now: Date): Promise<boolean> {
	const owner = await deps.db.select({ email: users.primaryEmail }).from(users).where(eq(users.id, row.ownerId)).get();
	// No address to warn: the invitation is kept (never removed unwarned) and reported.
	if (!owner?.email) throw new Error('the host has no email address to warn');
	// Another pass is sending it right now.
	if (row.retentionWarningClaimedAt && row.retentionWarningClaimedAt.getTime() > now.getTime() - CLAIM_TIMEOUT_MS) return false;
	// Claim it on the row as read, so two passes never both send it. The warning only counts once
	// the mail provider has accepted it (retention_warned_at, set below with the actual send time).
	const claimedAt = now;
	const claimed = await deps.db.update(invitations)
		.set({ retentionWarningFor: new Date(invitationAt), retentionWarnedAt: null, retentionWarningClaimedAt: claimedAt })
		.where(and(
			unchanged(row),
			sameValue(invitations.retentionWarningFor, row.retentionWarningFor),
			sameValue(invitations.retentionWarnedAt, row.retentionWarnedAt),
			sameValue(invitations.retentionWarningClaimedAt, row.retentionWarningClaimedAt)
		))
		.returning({ id: invitations.id });
	if (!claimed.length) return false;
	const mine = and(eq(invitations.id, row.id), eq(invitations.retentionWarningClaimedAt, claimedAt));
	try {
		await sendRetentionWarningEmail(deps.mail, {
			to: owner.email,
			invitationTitle: row.title,
			removeAt: new Date(Math.max(invitationAt, Date.now() + RETENTION_POLICY.invitationWarningDays * DAY_MS)),
			link: `${deps.mail.PUBLIC_ORIGIN}/dashboard/account`
		});
	} catch (error) {
		await deps.db.update(invitations)
			.set({ retentionWarningFor: row.retentionWarningFor, retentionWarnedAt: row.retentionWarnedAt, retentionWarningClaimedAt: null })
			.where(mine).run();
		throw error;
	}
	// The notice period starts when the email went out, not when the pass began.
	await deps.db.update(invitations).set({ retentionWarnedAt: new Date(), retentionWarningClaimedAt: null }).where(mine).run();
	return true;
}

/** Remove one invitation whose removal time has come, if nobody changed it since it was read. */
export async function removeDueInvitation(deps: RetentionDeps, row: InvitationRow, invitationAt: number): Promise<boolean> {
	if (!row.retentionWarnedAt) return false;
	const removed = await deps.db.delete(invitations)
		.where(and(
			unchanged(row),
			eq(invitations.retentionWarningFor, new Date(invitationAt)),
			eq(invitations.retentionWarnedAt, row.retentionWarnedAt)
		))
		.returning({ id: invitations.id });
	if (!removed.length) return false;
	// RSVPs, guests and publish requests cascade. Files go after the row: if this fails, the orphan
	// sweep finishes it (later in this pass or on the next one); the removal itself has happened.
	try {
		await deleteInvitationMedia(deps.bucket, deps.d1, row.id);
	} catch (error) {
		console.error(`retention: files of removed invitation ${row.id} left for the orphan sweep`, error);
	}
	return true;
}

/**
 * Uploads stored under this invitation that a page uses: its own draft or live version, or any
 * other invitation that links to them (a host can paste a photo's address into another invitation).
 */
/** Most other invitations read when checking whether an upload is linked from elsewhere. */
const MAX_LINKING = 20;

async function mediaInUse(deps: RetentionDeps, row: InvitationRow, uploadedBefore: number) {
	const own = referencedMedia(row.content, row.publishedContent);
	// Only look at other invitations when there is an old upload this one doesn't use (the search
	// reads other invitations' content, so it shouldn't run for every invitation).
	const old = await deps.d1.prepare('SELECT key FROM media_files WHERE invitation_id = ?1 AND created_at <= ?2')
		.bind(row.id, uploadedBefore).all<{ key: string }>();
	const candidates = old.results.map((r) => r.key).filter((key) => !own.has(mediaPath(key)));
	if (!candidates.length) return own;
	// One scan for all of them: ids of other invitations linking to anything stored under this one.
	const linking = await deps.d1.prepare(
		`SELECT id FROM invitations WHERE id != ?1 AND (instr(content, ?2) > 0 OR instr(published_content, ?2) > 0) LIMIT ${MAX_LINKING + 1}`
	).bind(row.id, `/media/inv/${row.id}/`).all<{ id: string }>();
	// Linked from more places than we read here: keep every candidate this pass.
	if (linking.results.length > MAX_LINKING) return new Set([...own, ...candidates.map(mediaPath)]);
	if (!linking.results.length) return own;
	const others = await deps.db.select({ content: invitations.content, publishedContent: invitations.publishedContent })
		.from(invitations).where(inArray(invitations.id, linking.results.map((r) => r.id))).all();
	return referencedMedia(row.content, row.publishedContent, ...others.flatMap((o) => [o.content, o.publishedContent]));
}

/** One bounded retention pass. See the module comment for the rules. */
export async function runRetention(deps: RetentionDeps, options: RetentionOptions = {}): Promise<RetentionReport> {
	const now = options.now ?? new Date();
	// Every cutoff below compares against now; an invalid date would make them all pass.
	if (!Number.isFinite(now.getTime())) throw new RangeError('runRetention needs a valid time');
	// Batches are sized so a whole pass stays well inside a Worker's 1,000 D1 queries.
	const limit = options.limit ?? 50;
	const report: RetentionReport = {
		invitationsChecked: 0, rsvpsRemoved: 0, warningsSent: 0, warningsFailed: 0, invitationsRemoved: 0,
		unusedMediaRemoved: 0, orphanedMediaInvitations: 0, authRecordsRemoved: 0,
		closuresFinished: 0, closureFilesRemoved: 0, closuresRemoved: 0, closureLinksRemoved: 0, failures: [], leftForLater: 0, hasMore: false
	};
	/** Work stopped by a LeftForLaterError: not a failure, and another pass does it. */
	const later = (error: unknown) => {
		if (!leftForLater(error)) return false;
		report.leftForLater++;
		report.hasMore = true;
		return true;
	};
	/** Run one step; a failure is logged and recorded, and the rest of the pass carries on. */
	const step = async (name: string, run: () => Promise<void>) => {
		try {
			await run();
		} catch (error) {
			if (later(error)) return;
			report.failures.push(name);
			console.error(`retention: ${name} failed`, error);
		}
	};

	// Page by id first, then read each row on its own: one row whose stored JSON can't be decoded
	// (or whose dates can't be computed) is kept and skipped, never stops the pass.
	// About six D1 queries per invitation: 50 keeps a pass well inside a Worker's 1,000-query limit.
	const page = options.invitations ?? 50;
	let ids: string[] = [];
	let scanned = false;
	await step(PAGE_LOOKUP_STEP, async () => {
		ids = (await deps.d1.prepare('SELECT id FROM invitations WHERE id > ?1 ORDER BY id LIMIT ?2')
			.bind(options.after ?? '', page).all<{ id: string }>()).results.map((r) => r.id);
		scanned = true;
	});
	for (const id of ids) {
		report.invitationsChecked++;
		let row: InvitationRow | undefined;
		let policy: ReturnType<typeof invitationRetention> = null;
		try {
			row = await deps.db.select().from(invitations).where(eq(invitations.id, id)).get();
			policy = row ? invitationRetention(row) : null;
		} catch (error) {
			if (!later(error)) console.error(`retention: invitation ${id} could not be read; kept`, error);
			continue;
		}
		// Content we can't read could hold a later event: keep everything.
		if (!row || !policy) continue;
		const nowMs = now.getTime();
		// warningAt is always before invitationAt.
		const current = row;
		let removed = false;
		if (nowMs >= policy.warningAt) {
			const at = removalTime(current, policy.invitationAt);
			if (at === null) {
				try {
					if (await warn(deps, current, policy.invitationAt, now)) report.warningsSent++;
				} catch (error) {
					if (!later(error)) {
						report.warningsFailed++;
						console.error(`retention: warning for invitation ${current.id} failed`, error);
					}
				}
				// RSVPs can still be due; the rest waits for the notice period.
			} else if (nowMs >= at) {
				// If removing its files fails after the row is gone, the orphan sweep finishes it later.
				await step(`removal of invitation ${current.id}`, async () => {
					removed = await removeDueInvitation(deps, current, policy.invitationAt);
					if (removed) report.invitationsRemoved++;
				});
			}
		}
		if (removed) continue;
		await step(`reply cleanup of invitation ${current.id}`, async () => {
			report.rsvpsRemoved += await pruneExpiredRsvps(deps.db, current, now);
		});
		// If this fails the files stay; a later pass tries again.
		await step(`unused uploads of invitation ${current.id}`, async () => {
			report.unusedMediaRemoved += await reclaimUnusedMedia(
				deps.bucket, deps.d1, current.id, await mediaInUse(deps, current, nowMs - RETENTION_POLICY.unusedPhotoDays * DAY_MS), nowMs, RETENTION_POLICY.unusedPhotoDays * DAY_MS
			);
		});
	}
	// If the page couldn't be read, continue from the same place next time.
	report.next = !scanned ? options.after : ids.length === page ? ids.at(-1) : undefined;
	if (!scanned || report.next) report.hasMore = true;

	// Files left behind by an interrupted invitation removal (here or from the dashboard).
	await step('orphaned upload lookup', async () => {
		const orphans = await deps.db.selectDistinct({ invitationId: mediaFiles.invitationId }).from(mediaFiles)
			.where(notExists(deps.db.select({ one: sql`1` }).from(invitations).where(eq(invitations.id, mediaFiles.invitationId))))
			.limit(Math.min(limit, 20)).all();
		for (const { invitationId } of orphans) {
			await step(`orphaned uploads of invitation ${invitationId}`, async () => {
				await deleteInvitationMedia(deps.bucket, deps.d1, invitationId);
				report.orphanedMediaInvitations++;
			});
		}
		if (orphans.length === Math.min(limit, 20)) report.hasMore = true;
	});

	await step('sign-in record cleanup', async () => {
		const auth = await deps.auth.pruneExpiredAuthRecords({
			createdBefore: new Date(now.getTime() - RETENTION_POLICY.authRecordDays * DAY_MS),
			now,
			limit: Math.min(limit, 1000)
		});
		report.authRecordsRemoved = auth.deleted;
		if (auth.hasMore) report.hasMore = true;
	});

	// Closures whose final OAuth erasure failed, then expired and abandoned exports.
	await step('closure completion', async () => {
		const finished = await finishClosures(deps.db, now, 10);
		report.closuresFinished = finished.finished;
		if (finished.hasMore) report.hasMore = true;
	});
	await step('closure cleanup', async () => {
		const closures = await purgeClosures(deps, now, limit * 2);
		report.closureFilesRemoved = closures.files;
		report.closuresRemoved = closures.closures;
		report.closureLinksRemoved = closures.links;
		if (closures.hasMore) report.hasMore = true;
	});

	// Rate-limit windows that ended over a day ago.
	await step('rate-limit cleanup', () => sweep(deps.d1, 24 * 60 * 60, now.getTime()));
	return report;
}

/** Record a host's sign-in for the idle-account rule (AuthFn afterSessionIssue hook). */
export async function recordSignIn(db: Db, userId: string, at = new Date()): Promise<void> {
	// Never move it back: two sign-ins can finish out of order.
	await db.insert(hostActivity).values({ userId, lastSignInAt: at })
		.onConflictDoUpdate({ target: hostActivity.userId, set: { lastSignInAt: sql`max(${hostActivity.lastSignInAt}, excluded.last_sign_in_at)` } }).run();
}
