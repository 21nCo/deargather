import { describe, expect, it } from 'vitest';
import { isReadOnly, READ_ONLY_MESSAGE, readOnlyResponse } from './read-only.ts';

const request = (method: string, headers: Record<string, string> = {}, path = '/x') =>
	new Request(`https://deargather.test${path}`, { method, headers });

describe('read-only mode', () => {
	it('is on only for READ_ONLY=1', () => {
		expect(isReadOnly('1')).toBe(true);
		for (const value of [undefined, '', '0', 'true', ' 1']) expect(isReadOnly(value)).toBe(false);
	});

	it('lets reads through and turns writes away with a 503', async () => {
		for (const method of ['GET', 'HEAD', 'OPTIONS']) expect(readOnlyResponse(request(method), '1')).toBeUndefined();
		for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
			const response = readOnlyResponse(request(method), '1');
			expect(response?.status).toBe(503);
			expect(response?.headers.get('retry-after')).toBe('600');
			expect(response?.headers.get('cache-control')).toBe('no-store');
			expect(response?.headers.get('access-control-allow-origin')).toBe('*');
		}
		expect(await readOnlyResponse(request('POST'), '1')?.text()).toBe(READ_ONLY_MESSAGE);
		expect(await readOnlyResponse(request('POST', { accept: 'application/json' }), '1')?.json()).toEqual({
			error: 'paused',
			message: READ_ONLY_MESSAGE
		});
	});

	it('answers enhanced form actions with an ActionResult error', async () => {
		const response = readOnlyResponse(request('POST', { accept: 'application/json', 'x-sveltekit-action': 'true' }), '1');
		expect(response?.status).toBe(503);
		expect(await response?.json()).toEqual({ type: 'error', status: 503, error: { message: READ_ONLY_MESSAGE } });
	});

	it('answers the OAuth client endpoints with an OAuth error, and the consent form with the message', async () => {
		for (const path of ['/auth/oauth/register', '/auth/oauth/token', '/auth/oauth/token/', '/auth/oauth/revoke', '/oauth/register', '/oauth/token', '/oauth/revoke']) {
			const response = readOnlyResponse(request('POST', {}, path), '1');
			expect(response?.status).toBe(503);
			expect(await response?.json()).toEqual({ error: 'temporarily_unavailable', error_description: READ_ONLY_MESSAGE });
		}
		const consent = readOnlyResponse(request('POST', { accept: 'text/html' }, '/oauth/consent/decide'), '1');
		expect(consent?.headers.get('content-type')).toContain('text/plain');
		expect(await consent?.text()).toBe(READ_ONLY_MESSAGE);
	});

	it('changes nothing when off', () => {
		for (const method of ['POST', 'PUT', 'DELETE']) expect(readOnlyResponse(request(method), undefined)).toBeUndefined();
		expect(readOnlyResponse(request('POST'), '')).toBeUndefined();
	});
});
