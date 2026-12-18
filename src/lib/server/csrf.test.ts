import { readdirSync, readFileSync } from 'node:fs';
import { join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { FORM_PAGE_REFERRER_POLICY, isCrossSiteForm } from './csrf.ts';

// The closed-account page reads Worker bindings from `cloudflare:workers`; tests supply an empty platform.
vi.hoisted(() => {
	(globalThis as Record<string, unknown>).__sveltekit_cloudflare_platform = { env: {} };
});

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
		// What a browser sends from a sandboxed frame, a data: URL or a page with `no-referrer`.
		expect(isCrossSiteForm(...req('/closed-account/open', { origin: 'null' }))).toBe(true);
		expect(isCrossSiteForm(...req('/oauth/consent/decide', { type: 'multipart/form-data; boundary=x', origin: 'https://evil.example' }))).toBe(true);
		expect(isCrossSiteForm(...req('/x', { type: 'text/plain', origin: 'https://evil.example' }))).toBe(true);
		expect(isCrossSiteForm(...req('/x', { type: null, origin: 'https://evil.example' }))).toBe(true);
	});

	it('allows same-site forms, non-form bodies, reads and the OAuth token endpoints', () => {
		expect(isCrossSiteForm(...req('/dashboard/x?/publish', { origin: O }))).toBe(false);
		expect(isCrossSiteForm(...req('/closed-account/open', { origin: O }))).toBe(false);
		expect(isCrossSiteForm(...req('/mcp', { type: 'application/json' }))).toBe(false);
		expect(isCrossSiteForm(...req('/x', { method: 'GET', type: null }))).toBe(false);
		expect(isCrossSiteForm(...req('/oauth/token'))).toBe(false);
		expect(isCrossSiteForm(...req('/auth/oauth/token'))).toBe(false);
		expect(isCrossSiteForm(...req('/auth/oauth/revoke', { origin: 'https://claude.ai' }))).toBe(false);
		expect(isCrossSiteForm(...req('/oauth/revoke', { origin: 'https://claude.ai' }))).toBe(false);
	});
});

describe('referrer policy on pages that post forms', () => {
	// With `no-referrer`, Chromium posts the page's own forms with `Origin: null`, which the check above refuses.
	it('lets the closed-account pages post their own forms', async () => {
		const pages = [await import('../../routes/closed-account/open/+page.server.ts'), await import('../../routes/closed-account/+page.server.ts')];
		for (const { load } of pages) {
			const headers: Record<string, string> = {};
			const event = {
				url: new URL(`${O}/closed-account`),
				locals: {},
				cookies: { get: () => undefined },
				setHeaders: (h: Record<string, string>) => Object.assign(headers, h)
			};
			await load(event as never);
			expect(headers['referrer-policy']).toBe(FORM_PAGE_REFERRER_POLICY);
			expect(headers['cache-control']).toBe('private, no-store');
		}
		expect(FORM_PAGE_REFERRER_POLICY).toBe('same-origin');
	});

	// A page-level `no-referrer` (a response header, or a referrer meta tag that a layout passes down to every page under
	// it) is allowed only where no form is posted. Per-element attributes (`rel="noreferrer"`, `referrerpolicy`) only
	// affect that link or resource, so they don't count.
	const NO_FORM_POSTS = new Set([
		// GET-only file downloads.
		'routes/closed-account/files/[closure]/[...path]/+server.ts',
		// Signs in with a JSON fetch, which isCrossSiteForm doesn't treat as a form.
		'routes/login/verify/+page.svelte'
	]);
	const PAGE_LEVEL_NO_REFERRER = [/referrer-policy['"]?\s*[:,]\s*['"]no-referrer['"]/i, /<meta\b[^>]*\bname\s*=\s*['"]?referrer['"]?[^>]*\bcontent\s*=\s*['"]?no-referrer\b/i];

	it('sends a page-level `no-referrer` only from routes that post no form', () => {
		const src = fileURLToPath(new URL('../..', import.meta.url));
		const files = [
			...(readdirSync(join(src, 'routes'), { recursive: true }) as string[]).map((f) => join('routes', f)),
			'hooks.server.ts',
			'app.html'
		]
			.filter((f) => /\.(ts|svelte|html)$/.test(f) && !/\.test\.ts$/.test(f))
			.map((f) => f.split(sep).join('/'));
		const setters = files.filter((f) => PAGE_LEVEL_NO_REFERRER.some((re) => re.test(readFileSync(join(src, f), 'utf8'))));
		expect(setters.filter((f) => !NO_FORM_POSTS.has(f))).toEqual([]);
		// Each listed route still sets it and still posts no form, so the list can't go stale.
		expect(setters.toSorted()).toEqual([...NO_FORM_POSTS].toSorted());
		for (const f of NO_FORM_POSTS) expect(readFileSync(join(src, f), 'utf8'), f).not.toMatch(/<form\b/i);
	});
});
