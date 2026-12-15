import { and, eq, gt, isNull, notExists, sql } from 'drizzle-orm';
import type { AuthFnServer } from 'authfn';
import { finishClosures, purgeClosures } from './account-closure.ts';
import { hostActivity, invitations, mediaFiles, type InvitationRow } from './db/app-schema.ts';
import type { Db } from './db/client.ts';
import { users } from './db/generated/authfn-schema.ts';
import { sweep } from './limits.ts';
import type { MailEnv } from './mail.ts';
import { sendRetentionWarningEmail } from './mail.ts';
import { deleteInvitationMedia, reclaimUnusedMedia, referencedMedia } from './media.ts';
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
 * itself: each delete re-checks the condition it acted on. Running it on a schedule is the
 * remaining step (DGR-11); until then it runs only when called.
 *
 * Idle host accounts (two years without a sign-in) are not removed yet: `host_activity` records
 * sign-ins from this release on, and no account can reach two years idle before December 2028.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

export interface RetentionDeps {
	db: Db;
	d1: D1Database;
	bucket: R2Bucket;
	auth: Pick<AuthFnServer, 'pruneExpiredAuthRecords'>;
	mail: MailEnv & { PUBLIC_ORIGIN: string };
}

export interface RetentionOptions {
	now?: Date;
	/** Invitations examined in this pass (ordered by id); continue from `next`. */
	invitations?: number;
	after?: string;
	/** Records removed per kind of auth record, closure file batch, and orphaned media batch. */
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

/** The same draft and live snapshot that was checked, so a host's edit since then wins. */
function unchanged(row: InvitationRow) {
	return and(
		eq(invitations.id, row.id),
		eq(invitations.updatedAt, row.updatedAt),
		row.publishedAt ? eq(invitations.publishedAt, row.publishedAt) : isNull(invitations.publishedAt),
		row.publishedVersion ? eq(invitations.publishedVersion, row.publishedVersion) : isNull(invitations.publishedVersion)
	);
}

async function warn(deps: RetentionDeps, row: InvitationRow, invitationAt: number, now: Date): Promise<boolean> {
	const owner = await deps.db.select({ email: users.primaryEmail }).from(users).where(eq(users.id, row.ownerId)).get();
	if (!owner?.email) return false;
	// Claim the warning first, so two passes never both send it; release the claim if sending fails.
	const claimed = await deps.db.update(invitations)
		.set({ retentionWarningFor: new Date(invitationAt), retentionWarnedAt: now })
		.where(and(
			unchanged(row),
			row.retentionWarningFor ? eq(invitations.retentionWarningFor, row.retentionWarningFor) : isNull(invitations.retentionWarningFor)
		))
		.returning({ id: invitations.id });
	if (!claimed.length) return false;
	const removeAt = new Date(Math.max(invitationAt, now.getTime() + RETENTION_POLICY.invitationWarningDays * DAY_MS));
	try {
		await sendRetentionWarningEmail(deps.mail, {
			to: owner.email,
			invitationTitle: row.title,
			removeAt,
			link: `${deps.mail.PUBLIC_ORIGIN}/dashboard/${encodeURIComponent(row.id)}`
		});
		return true;
	} catch (error) {
		await deps.db.update(invitations)
			.set({ retentionWarningFor: row.retentionWarningFor, retentionWarnedAt: row.retentionWarnedAt })
			.where(and(eq(invitations.id, row.id), eq(invitations.retentionWarnedAt, now))).run();
		throw error;
	}
}

/** Remove one invitation whose removal time has come, if nobody changed it since it was read. */
export async function removeDueInvitation(deps: RetentionDeps, row: InvitationRow, invitationAt: number): Promise<boolean> {
	const removed = await deps.db.delete(invitations)
		.where(and(unchanged(row), eq(invitations.retentionWarningFor, new Date(invitationAt))))
		.returning({ id: invitations.id });
	if (!removed.length) return false;
	// RSVPs, guests and publish requests cascade. Files go after the row: if this fails, the orphan
	// sweep below finishes it on a later pass.
	await deleteInvitationMedia(deps.bucket, deps.d1, row.id);
	return true;
}

/** One bounded retention pass. See the module comment for the rules. */
export async function runRetention(deps: RetentionDeps, options: RetentionOptions = {}): Promise<RetentionReport> {
	const now = options.now ?? new Date();
	const limit = options.limit ?? 200;
	const report: RetentionReport = {
		invitationsChecked: 0, rsvpsRemoved: 0, warningsSent: 0, warningsFailed: 0, invitationsRemoved: 0,
		unusedMediaRemoved: 0, orphanedMediaInvitations: 0, authRecordsRemoved: 0,
		closuresFinished: 0, closureFilesRemoved: 0, closuresRemoved: 0, closureLinksRemoved: 0, hasMore: false
	};

	const page = options.invitations ?? 200;
	const rows = await deps.db.select().from(invitations)
		.where(options.after ? gt(invitations.id, options.after) : undefined)
		.orderBy(invitations.id).limit(page).all();
	for (const row of rows) {
		report.invitationsChecked++;
		const policy = invitationRetention(row);
		// Content we can't read could hold a later event: keep everything.
		if (!policy) continue;
		const nowMs = now.getTime();
		if (nowMs >= policy.invitationAt || nowMs >= policy.warningAt) {
			const at = removalTime(row, policy.invitationAt);
			if (at === null) {
				try {
					if (await warn(deps, row, policy.invitationAt, now)) report.warningsSent++;
				} catch (error) {
					report.warningsFailed++;
					console.error(`retention: warning for invitation ${row.id} failed`, error);
				}
				// RSVPs can still be due; the rest waits for the notice period.
			} else if (nowMs >= at) {
				if (await removeDueInvitation(deps, row, policy.invitationAt)) {
					report.invitationsRemoved++;
					continue;
				}
			}
		}
		report.rsvpsRemoved += await pruneExpiredRsvps(deps.db, row, now);
		report.unusedMediaRemoved += await reclaimUnusedMedia(
			deps.bucket, deps.d1, row.id, referencedMedia(row.content, row.publishedContent), nowMs, RETENTION_POLICY.unusedPhotoDays * DAY_MS
		);
	}
	report.next = rows.length === page ? rows.at(-1)!.id : undefined;
	if (report.next) report.hasMore = true;

	// Files left behind by an interrupted invitation removal (here or from the dashboard).
	const orphans = await deps.db.selectDistinct({ invitationId: mediaFiles.invitationId }).from(mediaFiles)
		.where(notExists(deps.db.select({ one: sql`1` }).from(invitations).where(eq(invitations.id, mediaFiles.invitationId))))
		.limit(limit).all();
	for (const { invitationId } of orphans) await deleteInvitationMedia(deps.bucket, deps.d1, invitationId);
	report.orphanedMediaInvitations = orphans.length;
	if (orphans.length === limit) report.hasMore = true;

	const auth = await deps.auth.pruneExpiredAuthRecords({
		createdBefore: new Date(now.getTime() - RETENTION_POLICY.authRecordDays * DAY_MS),
		now,
		limit: Math.min(limit, 1000)
	});
	report.authRecordsRemoved = auth.deleted;
	if (auth.hasMore) report.hasMore = true;

	// Closures whose final OAuth erasure failed, then expired and abandoned exports.
	report.closuresFinished = await finishClosures(deps.db, now);
	const closures = await purgeClosures(deps, now, limit);
	report.closureFilesRemoved = closures.files;
	report.closuresRemoved = closures.closures;
	report.closureLinksRemoved = closures.links;
	if (closures.hasMore) report.hasMore = true;

	// Rate-limit windows that ended over a day ago.
	await sweep(deps.d1, 24 * 60 * 60, now.getTime());
	return report;
}

/** Record a host's sign-in for the idle-account rule (AuthFn afterSessionIssue hook). */
export async function recordSignIn(db: Db, userId: string, at = new Date()): Promise<void> {
	await db.insert(hostActivity).values({ userId, lastSignInAt: at })
		.onConflictDoUpdate({ target: hostActivity.userId, set: { lastSignInAt: at } }).run();
}
