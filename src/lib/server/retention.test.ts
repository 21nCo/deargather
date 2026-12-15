import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { hostActivity, invitations, mediaFiles, rsvps } from './db/app-schema.ts';
import { otp_challenges, sessions } from './db/generated/authfn-schema.ts';
import { getAuth } from './auth.ts';
import { createInvitation, getOwnedInvitation, publishInvitation, saveDraft } from './invitations.ts';
import { invitationRetention } from './retention-policy.ts';
import { removalTime, removeDueInvitation, runRetention, type RetentionDeps } from './retention.ts';
import { countRsvps, saveRsvp } from './rsvps.ts';
import { oauthHarness } from './test-oauth.ts';
import { memoryBucket } from './test-r2.ts';

const worker = vi.hoisted(() => {
	const platform = { env: {} as Record<string, unknown> };
	(globalThis as Record<string, unknown>).__sveltekit_cloudflare_platform = platform;
	return platform;
});

const ORIGIN = 'https://deargather.test';
const DAY = 24 * 60 * 60 * 1000;
const T0 = Date.parse('2027-01-01T00:00:00Z');
const reply = { name: 'Jay', phone: '+12025550120', events: { wedding: 1 }, meal: null, message: null };

/**
 * The retention drill: synthetic hosts, invitations, replies, photos and sign-in records, then
 * `runRetention` at and just before each boundary the privacy notice states.
 */
async function drill() {
	vi.setSystemTime(T0);
	const harness = await oauthHarness({ origin: ORIGIN });
	const r2 = memoryBucket();
	const env = { DB: harness.d1, MEDIA: r2.bucket, PUBLIC_ORIGIN: ORIGIN, EMAIL_DELIVERY: 'log', MAIL_FROM: 'DearGather <no-reply@deargather.test>' };
	worker.env = env;
	const auth = getAuth(env);
	const mail: string[] = [];
	vi.spyOn(console, 'info').mockImplementation((line: string) => void mail.push(String(line)));
	vi.spyOn(console, 'error').mockImplementation(() => undefined);
	const deps: RetentionDeps = { db: harness.db, d1: harness.d1, bucket: r2.bucket, auth, mail: env };
	const run = (at: number) => {
		vi.setSystemTime(at);
		return runRetention(deps, { now: new Date(at) });
	};
	const host = await harness.signIn('host@example.com');
	const invitation = async (date: string, partner = 'Asha') => {
		const row = await createInvitation(harness.db, host.userId, { partner1: partner, partner2: 'Ravi', date });
		expect(await publishInvitation(harness.db, row.id, host.userId)).toBe(true);
		expect((await saveRsvp(harness.db, row.id, reply)).ok).toBe(true);
		return (await getOwnedInvitation(harness.db, row.id, host.userId))!;
	};
	const photo = async (invitationId: string, digit: string, createdAt: number) => {
		const key = `inv/${invitationId}/${digit.repeat(32)}.png`;
		await r2.bucket.put(key, new Uint8Array([1]));
		await harness.db.insert(mediaFiles).values({ key, invitationId, bytes: 1, createdAt }).run();
		return key;
	};
	const row = (id: string) => harness.db.select().from(invitations).where(eq(invitations.id, id)).get();
	const warnings = () => mail.filter((l) => l.includes('will be removed on'));
	return { ...harness, r2, auth, deps, run, host, invitation, photo, row, mail, warnings };
}

beforeEach(() => void vi.useFakeTimers({ toFake: ['Date'] }));
afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
});

describe('retention drill', () => {
	it('removes replies at 180 days, warns at 30 days before a year, and removes the invitation and photos at a year', async () => {
		const t = await drill();
		const due = await t.invitation('2027-02-13');
		const later = await t.invitation('2027-06-13', 'Maya');
		const key = await t.photo(due.id, 'a', T0);
		const policy = invitationRetention(due)!;

		await t.run(policy.rsvpsAt - 1);
		expect(await countRsvps(t.db, due.id)).toBe(1);
		const replies = await t.run(policy.rsvpsAt);
		expect(replies.rsvpsRemoved).toBe(1);
		expect(await countRsvps(t.db, due.id)).toBe(0);
		expect(await countRsvps(t.db, later.id)).toBe(1);

		expect((await t.run(policy.warningAt - 1)).warningsSent).toBe(0);
		expect((await t.run(policy.warningAt)).warningsSent).toBe(1);
		expect(t.warnings()).toHaveLength(1);
		expect(t.warnings()[0]).toContain('to=host@example.com');
		// A second pass never sends it again.
		expect((await t.run(policy.warningAt + 1000)).warningsSent).toBe(0);

		expect((await t.run(policy.invitationAt - 1)).invitationsRemoved).toBe(0);
		expect(await t.row(due.id)).toBeDefined();
		const removed = await t.run(policy.invitationAt);
		expect(removed.invitationsRemoved).toBe(1);
		expect(await t.row(due.id)).toBeUndefined();
		expect(t.r2.keys(key)).toEqual([]);
		expect(await t.db.select().from(mediaFiles).where(eq(mediaFiles.invitationId, due.id)).all()).toHaveLength(0);
		expect(await t.row(later.id)).toBeDefined();
	});

	it('gives the full 30 days’ notice when the warning goes out late, and starts again after a reschedule', async () => {
		const t = await drill();
		const inv = await t.invitation('2027-02-13');
		const policy = invitationRetention(inv)!;

		// The first pass after the deadline only warns.
		const late = policy.invitationAt + 5 * DAY;
		expect(await t.run(late)).toMatchObject({ warningsSent: 1, invitationsRemoved: 0 });
		expect(t.warnings()[0]).toMatch(/will be removed on \d+ \w+ 2028/);
		expect((await t.run(late + 30 * DAY - 1)).invitationsRemoved).toBe(0);

		// The host moves the event a year later: the old warning no longer applies.
		const current = (await t.row(inv.id))!;
		const content = { ...current.content, events: current.content.events.map((e) => ({ ...e, date: '2028-02-13' })) };
		expect((await saveDraft(t.db, inv.id, t.host.userId, { title: current.title, design: current.design, content, saveId: 'move' }, current.updatedAt)).ok).toBe(true);
		expect(await publishInvitation(t.db, inv.id, t.host.userId)).toBe(true);
		expect((await t.run(late + 30 * DAY)).invitationsRemoved).toBe(0);
		expect(await t.row(inv.id)).toBeDefined();
		const moved = invitationRetention((await t.row(inv.id))!)!;
		expect(moved.invitationAt).toBeGreaterThan(policy.invitationAt);
		expect((await t.run(moved.warningAt)).warningsSent).toBe(1);
		expect((await t.run(moved.invitationAt)).invitationsRemoved).toBe(1);
	});

	it('retries a warning whose email failed, and never removes an invitation without one', async () => {
		const t = await drill();
		const inv = await t.invitation('2027-02-13');
		const policy = invitationRetention(inv)!;
		vi.mocked(console.info).mockImplementationOnce(() => {
			throw new Error('mail down');
		});
		expect(await t.run(policy.invitationAt)).toMatchObject({ warningsSent: 0, warningsFailed: 1, invitationsRemoved: 0 });
		expect(await t.row(inv.id)).toMatchObject({ retentionWarningFor: null, retentionWarnedAt: null });
		expect((await t.run(policy.invitationAt + 60 * DAY)).warningsSent).toBe(1);
		expect(await t.row(inv.id)).toBeDefined();
	});

	it('keeps an invitation that changed after it was read', async () => {
		const t = await drill();
		const inv = await t.invitation('2027-02-13');
		const policy = invitationRetention(inv)!;
		await t.run(policy.warningAt);
		const stale = (await t.row(inv.id))!;
		expect(removalTime(stale, policy.invitationAt)).toBe(policy.invitationAt);
		// The host saves between the read and the delete: the stale read removes nothing.
		await t.db.update(invitations).set({ updatedAt: new Date(stale.updatedAt.getTime() + 1) }).where(eq(invitations.id, inv.id)).run();
		vi.setSystemTime(policy.invitationAt);
		expect(await removeDueInvitation(t.deps, stale, policy.invitationAt)).toBe(false);
		expect(await t.row(inv.id)).toBeDefined();
		// The next pass reads the new version, which is still due, and removes it.
		expect((await t.run(policy.invitationAt)).invitationsRemoved).toBe(1);
	});

	it('removes uploads unused for 30 days, keeps used ones, and finishes interrupted removals', async () => {
		const t = await drill();
		const inv = await t.invitation('2030-02-13');
		const used = await t.photo(inv.id, 'b', T0);
		const unused = await t.photo(inv.id, 'c', T0);
		const current = (await t.row(inv.id))!;
		const content = { ...current.content, cover: { ...(current.content.cover ?? {}), src: `/media/${used}` } };
		expect((await saveDraft(t.db, inv.id, t.host.userId, { title: current.title, design: current.design, content, saveId: 'cover' }, current.updatedAt)).ok).toBe(true);

		expect((await t.run(T0 + 30 * DAY - 1)).unusedMediaRemoved).toBe(0);
		expect((await t.run(T0 + 30 * DAY)).unusedMediaRemoved).toBe(1);
		expect(t.r2.keys(`inv/${inv.id}/`)).toEqual([used]);

		// Files whose invitation row is gone (an interrupted removal) are cleaned up.
		const orphan = `inv/00000000-0000-4000-8000-000000000001/${'d'.repeat(32)}.png`;
		await t.r2.bucket.put(orphan, new Uint8Array([1]));
		await t.db.insert(mediaFiles).values({ key: orphan, invitationId: '00000000-0000-4000-8000-000000000001', bytes: 1, createdAt: T0 }).run();
		expect((await t.run(T0 + 31 * DAY)).orphanedMediaInvitations).toBe(1);
		expect(t.r2.keys(orphan)).toEqual([]);
	});

	it('removes sign-in code and session records once they are 30 days old and expired, and records sign-ins', async () => {
		const t = await drill();
		expect(await t.db.select().from(sessions).where(eq(sessions.userId, t.host.userId)).all()).toHaveLength(1);
		expect(await t.db.select().from(otp_challenges).all()).not.toHaveLength(0);
		// The harness server has no DearGather hooks; sign in through DearGather's own server too.
		vi.setSystemTime(T0 + DAY);
		await t.auth.router.handle(new Request(`${ORIGIN}/auth/otp/send`, {
			method: 'POST', headers: { 'content-type': 'application/json', origin: ORIGIN }, body: JSON.stringify({ email: 'host@example.com', purpose: 'sign-in' })
		}));
		const code = /code=(\d+)/.exec(t.mail.findLast((l) => l.includes('code='))!)![1];
		const verified = await t.auth.router.handle(new Request(`${ORIGIN}/auth/otp/verify`, {
			method: 'POST', headers: { 'content-type': 'application/json', origin: ORIGIN }, body: JSON.stringify({ email: 'host@example.com', code, purpose: 'sign-in' })
		}));
		expect(verified.ok).toBe(true);
		expect(await t.db.select().from(hostActivity).where(eq(hostActivity.userId, t.host.userId)).get()).toMatchObject({ lastSignInAt: new Date(T0 + DAY) });

		expect((await t.run(T0 + 30 * DAY - 1)).authRecordsRemoved).toBe(0);
		const at30 = await t.run(T0 + 30 * DAY + 1000);
		expect(at30.authRecordsRemoved).toBeGreaterThan(0);
		const left = await t.db.select().from(sessions).where(eq(sessions.userId, t.host.userId)).all();
		// Only the session started on day 1 is still inside its 30 days.
		expect(left.map((s) => s.createdAt.getTime())).toEqual([T0 + DAY]);
		await t.run(T0 + 31 * DAY + 1000);
		expect(await t.db.select().from(sessions).all()).toHaveLength(0);
		expect(await t.db.select().from(otp_challenges).all()).toHaveLength(0);
	});

	it('pages through invitations and reports where to continue', async () => {
		const t = await drill();
		for (let i = 0; i < 3; i++) await t.invitation('2030-02-13', `P${i}`);
		vi.setSystemTime(T0);
		const first = await runRetention(t.deps, { now: new Date(T0), invitations: 2 });
		expect(first).toMatchObject({ invitationsChecked: 2, hasMore: true });
		const second = await runRetention(t.deps, { now: new Date(T0), invitations: 2, after: first.next });
		expect(second).toMatchObject({ invitationsChecked: 1, next: undefined });
		expect(await t.db.select().from(rsvps).all()).toHaveLength(3);
	});

	it('refuses an invalid time before changing anything', async () => {
		const t = await drill();
		const inv = await t.invitation('2030-02-13');
		await expect(runRetention(t.deps, { now: new Date(Number.NaN) })).rejects.toThrow(RangeError);
		expect(await countRsvps(t.db, inv.id)).toBe(1);
	});

	it('carries on when one step fails, and finishes the removal on a later pass', async () => {
		const t = await drill();
		const due = await t.invitation('2027-02-13', 'Due');
		const key = await t.photo(due.id, 'f', T0);
		const current = (await t.row(due.id))!;
		const content = { ...current.content, cover: { ...(current.content.cover ?? {}), src: `/media/${key}` } };
		expect((await saveDraft(t.db, due.id, t.host.userId, { title: current.title, design: current.design, content, saveId: 'cover' }, current.updatedAt)).ok).toBe(true);
		const policy = invitationRetention((await t.row(due.id))!)!;
		await t.run(policy.warningAt);
		const warnedAt = (await t.row(due.id))!.retentionWarnedAt!.getTime();
		t.r2.fail('delete', (k) => k === key);
		const pass = await t.run(Math.max(policy.invitationAt, warnedAt + 30 * DAY));
		// The removal counts (the row is gone); its files are left for the orphan sweep.
		expect(pass).toMatchObject({ invitationsRemoved: 1, failures: [] });
		expect(await t.row(due.id)).toBeUndefined();
		// The later steps still ran: the orphan sweep in the same pass removed the files left behind.
		expect(pass.orphanedMediaInvitations).toBe(1);
		expect(t.r2.keys(key)).toEqual([]);
	});

	it('keeps an unreadable invitation and carries on with the rest', async () => {
		const t = await drill();
		const bad = await t.invitation('2027-02-13', 'Bad');
		const good = await t.invitation('2027-02-13', 'Good');
		await t.d1.prepare("UPDATE invitations SET content = '{not json' WHERE id = ?1").bind(bad.id).run();
		const policy = invitationRetention(good)!;
		const pass = await t.run(policy.rsvpsAt);
		expect(pass.invitationsChecked).toBe(2);
		expect(await countRsvps(t.db, good.id)).toBe(0);
		expect(await countRsvps(t.db, bad.id)).toBe(1);
	});

	it('keeps an upload that another invitation links to', async () => {
		const t = await drill();
		const owner = await t.invitation('2030-02-13', 'Owner');
		const other = await t.invitation('2030-02-13', 'Other');
		const shared = await t.photo(owner.id, 'e', T0);
		const current = (await t.row(other.id))!;
		const content = { ...current.content, cover: { ...(current.content.cover ?? {}), src: `https://deargather.test/media/${shared}` } };
		expect((await saveDraft(t.db, other.id, t.host.userId, { title: current.title, design: current.design, content, saveId: 'link' }, current.updatedAt)).ok).toBe(true);
		expect((await t.run(T0 + 31 * DAY)).unusedMediaRemoved).toBe(0);
		expect(t.r2.keys(shared)).toEqual([shared]);
	});

	it('takes over a warning claim left by a pass that stopped, and never removes on a claim alone', async () => {
		const t = await drill();
		const inv = await t.invitation('2027-02-13');
		const policy = invitationRetention(inv)!;
		// A pass claimed the warning and stopped before the email went out.
		await t.db.update(invitations).set({ retentionWarningFor: new Date(policy.invitationAt), retentionWarningClaimedAt: new Date(policy.invitationAt) })
			.where(eq(invitations.id, inv.id)).run();
		expect(await t.run(policy.invitationAt + 30 * 60 * 1000)).toMatchObject({ warningsSent: 0, invitationsRemoved: 0 });
		const takeover = await t.run(policy.invitationAt + 60 * 60 * 1000);
		expect(takeover).toMatchObject({ warningsSent: 1, invitationsRemoved: 0 });
		const warned = (await t.row(inv.id))!;
		expect(warned.retentionWarnedAt!.getTime()).toBe(policy.invitationAt + 60 * 60 * 1000);
		expect(warned.retentionWarningClaimedAt).toBeNull();
		expect((await t.run(warned.retentionWarnedAt!.getTime() + 30 * DAY)).invitationsRemoved).toBe(1);
	});

	it('removes the activity record with the account and never moves a sign-in back', async () => {
		const t = await drill();
		const { recordSignIn } = await import('./retention.ts');
		await recordSignIn(t.db, t.host.userId, new Date(T0 + 2 * DAY));
		await recordSignIn(t.db, t.host.userId, new Date(T0 + DAY));
		expect(await t.db.select().from(hostActivity).get()).toMatchObject({ lastSignInAt: new Date(T0 + 2 * DAY) });
		await t.d1.prepare('DELETE FROM authfn_sessions WHERE user_id = ?1').bind(t.host.userId).run();
		await t.d1.prepare('DELETE FROM authfn_otp_challenges').run();
		await t.d1.prepare('DELETE FROM authfn_users WHERE id = ?1').bind(t.host.userId).run();
		expect(await t.db.select().from(hostActivity).all()).toHaveLength(0);
	});
});
