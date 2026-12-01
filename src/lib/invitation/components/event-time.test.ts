import { render } from 'svelte/server';
import { expect, it } from 'vitest';
import EventTime from './EventTime.svelte';

it('renders the venue wall time alone before the guest component mounts', () => {
	const { body } = render(EventTime, {
		props: {
			event: { id: 'ceremony', kind: 'ceremony', name: 'Ceremony', date: '2027-02-13', start: '19:00' },
			venueZone: 'America/Chicago',
			lang: 'en',
			region: 'US'
		}
	});
	expect(body).toContain('7:00 PM');
	expect(body).not.toContain('CST');
	expect(body).not.toContain('your time');
});
