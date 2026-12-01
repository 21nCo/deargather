import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import DirectionsMenu from './DirectionsMenu.svelte';

const venue = { name: 'Sparrow Hall', address: '123 Sparrow Ln, Larkswell, TX 78701', lang: 'en' as const };

describe('venue directions', () => {
	it('offers both maps in a disclosure when there is only an address', () => {
		const { body } = render(DirectionsMenu, { props: venue });
		expect(body).toMatch(/<summary[^>]*>.*Directions.*<\/summary>/s);
		expect(body).toContain('https://www.google.com/maps/search/?api=1&amp;query=Sparrow+Hall');
		expect(body).toContain('https://maps.apple.com/?q=Sparrow+Hall');
	});

	it('uses the pasted link alone when one was supplied', () => {
		const { body } = render(DirectionsMenu, { props: { ...venue, mapsUrl: 'https://example.com/sparrow-map' } });
		expect(body).toContain('href="https://example.com/sparrow-map"');
		expect(body.match(/<a\s/g)).toHaveLength(1);
		expect(body).not.toContain('<details');
	});

	it('omits Directions when both address and pasted link are missing', () => {
		const { body } = render(DirectionsMenu, { props: { ...venue, address: ' ' } });
		expect(body).not.toContain('Directions');
	});

	it('keeps Apple Maps available when the address exceeds the Google Maps URL limit', () => {
		const { body } = render(DirectionsMenu, { props: { ...venue, address: 'తెలుగు'.repeat(50) } });
		expect(body).toContain('Apple Maps');
		expect(body).not.toContain('Google Maps');
	});
});
