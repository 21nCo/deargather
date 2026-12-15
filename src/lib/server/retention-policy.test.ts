import { describe, expect, it } from 'vitest';
import { getDb } from './db/client.ts';
import { createInvitation, getOwnedInvitation, publishInvitation, saveDraft, starterContent } from './invitations.ts';
import { invitationRetention, pruneExpiredRsvps } from './retention-policy.ts';
import { countRsvps, saveRsvp } from './rsvps.ts';
import { migratedD1 } from './test-d1.ts';

describe('invitation retention', () => {
	it('uses the final event end, including an overnight event, and warns 30 calendar days before expiry', () => {
		const content = starterContent({ partner1: 'Asha', partner2: 'Ravi', date: '2028-02-28', timezone: 'Asia/Kolkata' });
		content.events = [
			{ ...content.events[0], start: '22:00', end: '02:00' }
		];
		const target = invitationRetention({ content, publishedContent: null });
		expect(target).toEqual({
			rsvpsAt: Date.parse('2028-08-26T20:30:00Z'),
			invitationAt: Date.parse('2029-02-27T20:30:00Z'),
			warningAt: Date.parse('2029-01-28T20:30:00Z')
		});
	});

	it('never moves a deadline earlier when it falls in a daylight-saving gap', () => {
		const content = starterContent({ partner1: 'Avery', partner2: 'Jordan', date: '2026-09-14', region: 'US', timezone: 'America/New_York' });
		content.events = [{ ...content.events[0], start: '23:30', end: '02:30' }];
		// 180 days after 02:30 on 15 September is 02:30 on 14 March 2027, which clocks skip in New York.
		expect(invitationRetention({ content, publishedContent: null })!.rsvpsAt).toBe(Date.parse('2027-03-14T07:30:00Z'));
	});

	it('keeps a valid time on the day the clocks change', () => {
		const content = starterContent({ partner1: 'Avery', partner2: 'Jordan', date: '2026-09-15', region: 'US', timezone: 'America/New_York' });
		content.events = [{ ...content.events[0], start: '14:00', end: '17:00' }];
		// 180 days later is 14 March 2027, the day clocks go forward; 17:00 that day exists (EDT).
		expect(new Date(invitationRetention({ content, publishedContent: null })!.rsvpsAt).toISOString()).toBe('2027-03-14T21:00:00.000Z');
	});

	it('preserves the later published deadline and skips data it cannot validate', () => {
		const content = starterContent({ partner1: 'Asha', partner2: 'Ravi', date: '2027-02-13' });
		const publishedContent = starterContent({ partner1: 'Asha', partner2: 'Ravi', date: '2027-03-13' });
		expect(invitationRetention({ content, publishedContent })).toEqual(invitationRetention({
			content: publishedContent, publishedContent: null
		}));
		expect(invitationRetention({ content, publishedContent: { ...publishedContent, events: [] } })).toBeNull();
	});

	it('deletes only the due invitation’s replies and refuses stale dates after a reschedule', async () => {
		const d1 = await migratedD1();
		await d1.prepare("INSERT INTO authfn_users (id, primary_email, created_at, updated_at) VALUES ('test-host', 'host@example.test', 0, 0)").run();
		const db = getDb(d1);
		const first = await createInvitation(db, 'test-host', { partner1: 'Asha', partner2: 'Ravi', date: '2027-02-13' });
		const another = await createInvitation(db, 'test-host', { partner1: 'Maya', partner2: 'Neel', date: '2027-02-13' });
		expect(await publishInvitation(db, first.id, 'test-host')).toBe(true);
		const reply = { name: 'Jay', phone: '+12025550120', events: { wedding: 1 }, meal: null, message: null };
		expect((await saveRsvp(db, first.id, reply)).ok).toBe(true);
		expect((await saveRsvp(db, another.id, reply)).ok).toBe(true);

		const published = (await getOwnedInvitation(db, first.id, 'test-host'))!;
		const previousDeadline = invitationRetention(published)!.rsvpsAt;
		const newContent = { ...published.content, events: published.content.events.map((event) => ({ ...event, date: '2027-04-13' })) };
		expect((await saveDraft(db, first.id, 'test-host', {
			title: published.title, design: published.design, content: newContent, saveId: 'reschedule'
		}, published.updatedAt)).ok).toBe(true);
		expect(await pruneExpiredRsvps(db, published, new Date(previousDeadline))).toBe(0);

		const moved = (await getOwnedInvitation(db, first.id, 'test-host'))!;
		const deadline = invitationRetention(moved)!.rsvpsAt;
		expect(deadline).toBeGreaterThan(previousDeadline);
		expect(await pruneExpiredRsvps(db, moved, new Date(deadline - 1))).toBe(0);
		expect(await pruneExpiredRsvps(db, moved, new Date(deadline))).toBe(1);
		expect(await pruneExpiredRsvps(db, moved, new Date(deadline))).toBe(0);
		expect(await countRsvps(db, another.id)).toBe(1);
	});
});
