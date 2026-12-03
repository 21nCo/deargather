import { describe, expect, it } from 'vitest';
import { DISCLOSURE_DAYS, POSTMORTEM_DAYS, SECURITY_CONTACT, SECURITY_TXT_EXPIRES, securityTxt } from './security.ts';
import { RESERVED_SLUGS } from './server/slugs.ts';
import { GET as wellKnown } from '../routes/.well-known/security.txt/+server.ts';
import landingSource from '../routes/+page.svelte?raw';
import pageSource from '../routes/security/+page.svelte?raw';
import footerSource from './ui/SiteFooter.svelte?raw';

const DAY = 24 * 60 * 60 * 1000;

describe('security.txt (RFC 9116)', () => {
	it('has the approved fields, in order, for the host that serves it', () => {
		expect(securityTxt('https://deargather.co', '2027-12-03T00:00:00Z')).toBe(
			[
				'Contact: mailto:security@21n.co',
				'Expires: 2027-12-03T00:00:00Z',
				'Policy: https://deargather.co/security',
				'Preferred-Languages: en',
				'Canonical: https://deargather.co/.well-known/security.txt',
				''
			].join('\n')
		);
	});

	it('expires one year after the build', () => {
		expect(SECURITY_TXT_EXPIRES).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);
		const days = (Date.parse(SECURITY_TXT_EXPIRES) - Date.now()) / DAY;
		expect(days).toBeGreaterThan(364);
		expect(days).toBeLessThanOrEqual(365);
	});

	it('is served as plain text at the well-known path, naming the serving host', async () => {
		const response = await wellKnown({ url: new URL('https://deargather.co/.well-known/security.txt') } as never);
		expect(response.status).toBe(200);
		expect(response.headers.get('content-type')).toBe('text/plain; charset=utf-8');
		expect(await response.text()).toBe(securityTxt('https://deargather.co'));
	});

	it('redirects plain http to https, except on local hosts', async () => {
		const get = (href: string) => wellKnown({ url: new URL(href) } as never) as Promise<Response>;
		const insecure = await get('http://deargather.co/.well-known/security.txt');
		expect(insecure.status).toBe(308);
		expect(insecure.headers.get('location')).toBe('https://deargather.co/.well-known/security.txt');
		for (const local of ['http://localhost:5173', 'http://127.0.0.1:4173', 'http://[::1]:5173']) {
			const response = await get(`${local}/.well-known/security.txt`);
			expect(response.status).toBe(200);
			expect(await response.text()).toBe(securityTxt(local));
		}
	});
});

describe('/security disclosure policy', () => {
	it('states only the approved commitments, scoped to DearGather', () => {
		const page = pageSource;
		expect(SECURITY_CONTACT).toBe('security@21n.co');
		expect(DISCLOSURE_DAYS).toBe(90);
		expect(POSTMORTEM_DAYS).toBe(14);
		for (const text of [
			'{SECURITY_CONTACT}',
			'within a few working days',
			'within {DISCLOSURE_DAYS} days, or sooner once a fix ships',
			'postmortem within {POSTMORTEM_DAYS} days of any incident that affects users',
			'In scope: deargather.co and the code in 21nCo/deargather.',
			'Test only against invitations and accounts you own',
			"Don't run denial-of-service tests or send spam.",
			'Out of scope: third-party services we use, and social engineering.',
			'Safe harbour'
		]) {
			expect(page).toContain(text);
		}
		// GitHub's private vulnerability reporting is off on 21nCo/deargather, so the page offers email only.
		expect(page).not.toMatch(/bounty|reward|SLA|guarantee|take security seriously|24 hours|hours|advisories/iu);
	});

	it('is linked from the landing footer and can never be an invitation link', () => {
		expect(footerSource).toContain('href="/security"');
		expect(landingSource).toContain('<SiteFooter />');
		expect(RESERVED_SLUGS.has('security')).toBe(true);
	});
});
