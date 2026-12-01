import { describe, expect, it } from 'vitest';
import { venueCity, venueMapLinks } from './venue.ts';

describe('venue city', () => {
	it.each([
		['123 Sparrow Ln, Larkswell, TX', 'Larkswell'],
		['123 Sparrow Ln, Larkswell, TX 78701', 'Larkswell'],
		['123 Sparrow Ln, Larkswell, TX 78701-1234', 'Larkswell'],
		['123 Sparrow Ln, Larkswell, 78701, USA', 'Larkswell'],
		['123 Sparrow Ln, Larkswell, 787011234, US', 'Larkswell'],
		['123 Sparrow Ln, Larkswell, 78701-1234, United States', 'Larkswell'],
		['123 Sparrow Ln, Larkswell, TX 78701, United States of America', 'Larkswell'],
		['Sparrow Lane, Hyderabad, 500033, India', 'Hyderabad'],
		['Sparrow Lane, Hyderabad 500033', 'Hyderabad'],
		['Sparrow Lane, Hyderabad - 500033, India', 'Hyderabad'],
		['Kondapur, Hyderabad', 'Hyderabad'],
		['Sparrow Lane, Fernwick, Exampleland', 'Exampleland'],
		['123 Sparrow Ln, Fernwick, BC', 'BC'],
		['123 Sparrow Ln, Fernwick, DC 20001', 'Fernwick'],
		['TX 78701, USA', ''],
		['', '']
	])('extracts the city from %j', (address, expected) => {
		expect(venueCity('', address)).toBe(expected);
	});

	it('prefers a city provided by the host', () => {
		expect(venueCity('  Fernwick  ', '123 Sparrow Ln, Larkswell, TX 78701')).toBe('Fernwick');
	});
});

describe('venue search links', () => {
	it('encodes the name and address as one search parameter', () => {
		const name = 'Sparrow & Finch Hall 🎉';
		const address = '123 Sparrow Ln #4, Larkswell, TX 78701';
		const query = `${name}, ${address}`;
		const links = venueMapLinks(name, address);
		const google = new URL(links.google ?? '');
		const apple = new URL(links.apple);
		expect(`${google.origin}${google.pathname}`).toBe('https://www.google.com/maps/search/');
		expect([...google.searchParams]).toEqual([['api', '1'], ['query', query]]);
		expect(`${apple.origin}${apple.pathname}`).toBe('https://maps.apple.com/');
		expect([...apple.searchParams]).toEqual([['q', query]]);
	});

	it('searches for the address alone when the full Google URL is too long', () => {
		const name = 'తెలుగు'.repeat(50);
		const address = '123 Sparrow Ln, Larkswell, TX 78701';
		const links = venueMapLinks(name, address);
		expect(new URL(links.google ?? '').searchParams.get('query')).toBe(address);
		expect(new URL(links.apple).searchParams.get('q')).toBe(`${name}, ${address}`);
	});
});
