import { describe, expect, it } from 'vitest';
import { countdownLabel, glance } from './glance';
import { invitationContentSchema } from './schema';
import { starterContent } from '../server/invitations.ts';

const content = (events: object[]) =>
	invitationContentSchema.parse({ ...starterContent({ partner1: 'Meera', partner2: 'Karthik', date: '2027-02-13' }), events });

describe('glance', () => {
	const c = content([
		{ id: 'wedding', kind: 'wedding', name: 'Wedding', date: '2027-02-13', start: '10:00', main: true },
		{ id: 'sangeet', kind: 'sangeet', name: 'Sangeet', date: '2027-02-12', start: '19:00', end: '23:00' }
	]);

	it('counts calendar days to the main function in its time zone', () => {
		// 18:45 UTC on 11 Feb is already 12 Feb in India.
		const g = glance(c, new Date('2027-02-11T18:45:00Z'))!;
		expect(g).toMatchObject({ date: '2027-02-13', daysLeft: 1, countdown: 'Tomorrow' });
		expect(g.events.map((e) => [e.id, e.next, e.past])).toEqual([
			['sangeet', true, false],
			['wedding', false, false]
		]);
	});

	it('marks finished functions and the next one', () => {
		// 23:30 IST on 12 Feb: the sangeet has ended.
		const g = glance(c, new Date('2027-02-12T18:00:00Z'))!;
		expect(g.events.map((e) => [e.id, e.next, e.past])).toEqual([
			['sangeet', false, true],
			['wedding', true, false]
		]);
		expect(glance(c, new Date('2027-03-01T00:00:00Z'))!.events.every((e) => e.past && !e.next)).toBe(true);
		// 20:00 IST on 12 Feb: the sangeet is under way and still next.
		const during = glance(c, new Date('2027-02-12T14:30:00Z'))!.events[0];
		expect(during).toMatchObject({ id: 'sangeet', now: true, next: true, past: false });
	});

	it('labels the countdown', () => {
		expect([0, 1, -1, 87, -3].map(countdownLabel)).toEqual(['Today', 'Tomorrow', 'Yesterday', 'In 87 days', '3 days ago']);
	});
});
