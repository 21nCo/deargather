import { describe, expect, it } from 'vitest';
import { aliasRedirect } from './hosts.ts';

const ALIASES = 'www.deargather.co, deargather.21n.dev';
const ORIGIN = 'https://deargather.co';

describe('aliasRedirect', () => {
	it('sends alias hosts to the same path and query on the main origin', () => {
		expect(aliasRedirect(new URL('https://deargather.21n.dev/sample-meera-weds-karthik?lang=te'), ALIASES, ORIGIN)).toBe(
			'https://deargather.co/sample-meera-weds-karthik?lang=te'
		);
		expect(aliasRedirect(new URL('https://WWW.deargather.co/'), ALIASES, ORIGIN)).toBe('https://deargather.co/');
	});

	it('leaves the main origin and unknown hosts alone', () => {
		expect(aliasRedirect(new URL('https://deargather.co/dashboard'), ALIASES, ORIGIN)).toBeUndefined();
		expect(aliasRedirect(new URL('https://example.com/'), ALIASES, ORIGIN)).toBeUndefined();
		expect(aliasRedirect(new URL('http://localhost:5173/'), '', 'http://localhost:5173')).toBeUndefined();
	});

	it('keeps the host when the path looks like another URL', () => {
		for (const path of ['//evil.example/phish?x=1', '/\\evil.example/x', '/.//evil.example/x']) {
			const target = aliasRedirect(new URL(`https://deargather.21n.dev${path}`), ALIASES, ORIGIN);
			expect(new URL(target ?? '').host).toBe('deargather.co');
		}
	});

	it('never redirects a host to itself', () => {
		expect(aliasRedirect(new URL('https://deargather.co/'), 'deargather.co', ORIGIN)).toBeUndefined();
	});
});
