import { and, eq, exists, isNull } from 'drizzle-orm';
import { invitationContentSchema, type InvitationContent } from '#lib/invitation/schema.ts';
import { addDays, dateIn, eventEnd, zonedToUtcNotBefore } from '#lib/invitation/time.ts';
import { invitations, rsvps, type InvitationRow } from './db/app-schema.ts';
import type { Db } from './db/client.ts';

export const RETENTION_POLICY = {
	rsvpDaysAfterLastEvent: 180,
	invitationYearsAfterLastEvent: 1,
	invitationWarningDays: 30,
	unusedPhotoDays: 30,
	idleAccountYears: 2,
	authRecordDays: 30
} as const;

function anniversary(date: string, years: number): string {
	const [year, month, day] = date.split('-').map(Number);
	const targetYear = year + years;
	const lastDay = new Date(Date.UTC(targetYear, month, 0)).getUTCDate();
	return `${targetYear}-${String(month).padStart(2, '0')}-${String(Math.min(day, lastDay)).padStart(2, '0')}`;
}

function deadlines(content: InvitationContent) {
	const { events, timezone } = content;
	const end = new Date(Math.max(...events.map((event) => eventEnd(event, timezone).getTime())));
	const date = dateIn(end, timezone);
	const time = new Intl.DateTimeFormat('en-GB', {
		timeZone: timezone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
	}).format(end);
	const removeDate = anniversary(date, RETENTION_POLICY.invitationYearsAfterLastEvent);
	return {
		rsvpsAt: zonedToUtcNotBefore(addDays(date, RETENTION_POLICY.rsvpDaysAfterLastEvent), time, timezone).getTime(),
		invitationAt: zonedToUtcNotBefore(removeDate, time, timezone).getTime(),
		warningAt: zonedToUtcNotBefore(addDays(removeDate, -RETENTION_POLICY.invitationWarningDays), time, timezone).getTime()
	};
}

/** Both the draft and live invitation may contain a rescheduled event. Use the later deadline. */
export function invitationRetention(invitation: Pick<InvitationRow, 'content' | 'publishedContent'>) {
	const draft = invitationContentSchema.safeParse(invitation.content);
	const live = invitation.publishedContent === null ? null : invitationContentSchema.safeParse(invitation.publishedContent);
	// A record we cannot read could contain a later event.
	if (!draft.success || live?.success === false) return null;
	const d = deadlines(draft.data);
	if (!live) return d;
	const p = deadlines(live.data);
	return {
		rsvpsAt: Math.max(d.rsvpsAt, p.rsvpsAt),
		invitationAt: Math.max(d.invitationAt, p.invitationAt),
		warningAt: Math.max(d.warningAt, p.warningAt)
	};
}

/** Purge replies only while both snapshots still match the invitation that was checked. */
export async function pruneExpiredRsvps(db: Db, invitation: InvitationRow, now: Date): Promise<number> {
	const policy = invitationRetention(invitation);
	if (!policy || !Number.isFinite(now.getTime()) || now.getTime() < policy.rsvpsAt) return 0;
	const sameVersion = db.select({ id: invitations.id }).from(invitations).where(and(
		eq(invitations.id, invitation.id),
		eq(invitations.updatedAt, invitation.updatedAt),
		invitation.publishedAt ? eq(invitations.publishedAt, invitation.publishedAt) : isNull(invitations.publishedAt),
		invitation.publishedVersion ? eq(invitations.publishedVersion, invitation.publishedVersion) : isNull(invitations.publishedVersion)
	));
	const result = await db.delete(rsvps)
		.where(and(eq(rsvps.invitationId, invitation.id), exists(sameVersion)))
		.returning({ id: rsvps.id });
	return result.length;
}
