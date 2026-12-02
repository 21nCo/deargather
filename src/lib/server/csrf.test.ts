import { describe, expect, it } from 'vitest';
import { isCrossSiteForm } from './csrf.ts';

const O = 'https://deargather.co';
const req = (path: string, init: { method?: string; type?: string | null; origin?: string | null } = {}) => {
	const headers = new Headers();
	if (init.type !== null) headers.set('content-type', init.type ?? 'application/x-www-form-urlencoded');
	if (init.origin) headers.set('origin', init.origin);
	return [new Request(O + path, { method: init.method ?? 'POST', headers, body: init.method === 'GET' ? undefined : 'a=1' }), new URL(O + path)] as const;
};

describe('cross-site form check', () => {
	it('blocks form posts from other sites or without an origin', () => {
		expect(isCrossSiteForm(...req('/dashboard/x?/publish', { origin: 'https://evil.example' }))).toBe(true);
		expect(isCrossSiteForm(...req('/dashboard/x?/publish'))).toBe(true);
		expect(isCrossSiteForm(...req('/oauth/consent/decide', { type: 'multipart/form-data; boundary=x', origin: 'https://evil.example' }))).toBe(true);
		expect(isCrossSiteForm(...req('/x', { type: 'text/plain', origin: 'https://evil.example' }))).toBe(true);
		expect(isCrossSiteForm(...req('/x', { type: null, origin: 'https://evil.example' }))).toBe(true);
	});

	it('allows same-site forms, non-form bodies, reads and the OAuth token endpoints', () => {
		expect(isCrossSiteForm(...req('/dashboard/x?/publish', { origin: O }))).toBe(false);
		expect(isCrossSiteForm(...req('/mcp', { type: 'application/json' }))).toBe(false);
		expect(isCrossSiteForm(...req('/x', { method: 'GET', type: null }))).toBe(false);
		expect(isCrossSiteForm(...req('/oauth/token'))).toBe(false);
		expect(isCrossSiteForm(...req('/auth/oauth/token'))).toBe(false);
		expect(isCrossSiteForm(...req('/auth/oauth/revoke', { origin: 'https://claude.ai' }))).toBe(false);
		expect(isCrossSiteForm(...req('/oauth/revoke', { origin: 'https://claude.ai' }))).toBe(false);
	});
});
