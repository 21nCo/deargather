import { describe, expect, it, vi } from 'vitest';
import { campaignFrom } from '#lib/attribution.ts';
import { captureEvent, eventPayload, projectKey, signupAttribution } from './analytics.ts';

describe('campaign attribution', () => {
	it('accepts a short lower-case placement and variant', () => {
		expect(campaignFrom('openai-ads-a')).toBe('openai-ads-a');
		expect(campaignFrom('landing-indian-weddings-header')).toBe('landing-indian-weddings-header');
	});

	it.each(['', 'direct', 'OpenAI-Ads-A', 'sample--a', 'openai-ads-a\n', '202-555-0123', 'https://example.org', 'test@example.org', 'name-surname', null, 42])(
		'rejects %j',
		(value) => expect(campaignFrom(value)).toBeUndefined()
	);

	it('reads attribution only from its checked metadata field', () => {
		expect(signupAttribution({ deargatherSignupFrom: 'landing-home-hero' })).toBe('landing-home-hero');
		expect(signupAttribution({ deargatherSignupFrom: 'test@example.org' })).toBeUndefined();
		expect(signupAttribution(null)).toBeUndefined();
	});
});

describe('analytics event contract', () => {
	it('leaves redirects unfollowed using the Workers fetch mode', async () => {
		const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 307 }));
		try {
			await captureEvent('test-project-key', { event: 'signup_completed', hostId: 'test-host' });
			expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
				'https://us.i.posthog.com/capture/',
				expect.objectContaining({ method: 'POST', redirect: 'manual' })
			);
		} finally {
			fetchMock.mockRestore();
		}
	});

	it('sends only stable internal IDs and the attribution label', () => {
		const host = { hostId: 'test-host', from: 'openai-ads-a', email: 'test@example.org' };
		expect(eventPayload({ event: 'signup_completed', ...host })).toEqual({
			event: 'signup_completed',
			distinct_id: 'test-host',
			properties: { $geoip_disable: true, $process_person_profile: false, from: 'openai-ads-a' }
		});
		const content = { invitationId: 'test-invitation', title: 'Private invitation', guests: [{ name: 'Test Guest' }] };
		expect(eventPayload({ event: 'invitation_published', ...host, ...content, from: host.email })).toEqual({
			event: 'invitation_published',
			distinct_id: 'test-host',
			properties: { $geoip_disable: true, $process_person_profile: false, invitation_id: 'test-invitation' }
		});
	});

	it('keeps production keys off dev and preview requests', () => {
		const production = { PUBLIC_ORIGIN: 'https://deargather.co', POSTHOG_PROJECT_KEY: 'test-production' };
		const dev = { PUBLIC_ORIGIN: 'https://deargather.21n.dev', POSTHOG_PROJECT_KEY: 'test-dev' };
		expect(projectKey(production, new URL(production.PUBLIC_ORIGIN))).toBe('test-production');
		expect(projectKey(production, new URL('https://preview.example.org'))).toBeUndefined();
		expect(projectKey(dev, new URL(production.PUBLIC_ORIGIN))).toBeUndefined();
		expect(projectKey(dev, new URL(dev.PUBLIC_ORIGIN))).toBe('test-dev');
		expect(projectKey(dev, new URL('https://preview.example.org'))).toBe('test-dev');
		expect(projectKey({ PUBLIC_ORIGIN: dev.PUBLIC_ORIGIN }, new URL(dev.PUBLIC_ORIGIN))).toBeUndefined();
	});
});
