import { render } from 'svelte/server';
import { expect, it, vi } from 'vitest';
import { SEED_INVITATIONS } from '#lib/server/seed.ts';
import { TEST_SITE_KEY } from '#lib/server/turnstile.ts';
import GuestPage from './+page.svelte';
import type { PageData } from './$types';

const { page } = vi.hoisted(() => ({ page: { url: new URL('https://example.com') } }));
vi.mock('$app/state', () => ({ page }));

const sample = SEED_INVITATIONS[0];
const data: PageData = {
	slug: sample.slug,
	title: sample.title,
	content: { ...sample.content, languages: { default: 'en', available: ['en', 'es', 'te'] } },
	design: sample.design,
	requestedLang: null,
	skipGate: true,
	ogVersion: 'test',
	turnstileSiteKey: TEST_SITE_KEY,
	sample: true,
	noindex: false
};

it.each([
	{ query: '', rendered: 'en', switchTo: 'es', label: 'Español' },
	{ query: '&lang=es', rendered: 'es', switchTo: 'en', label: 'English' }
])('renders $rendered before mount and lets the guest switch to $switchTo', ({ query, rendered, switchTo, label }) => {
	page.url = new URL(`https://example.com/${data.slug}?gate=0${query}`);
	const { body } = render(GuestPage, {
		props: {
			data: { ...data, requestedLang: page.url.searchParams.get('lang') },
			params: { slug: data.slug },
			form: null
		}
	});

	expect(body).toMatch(new RegExp(`href="\\?gate=0&amp;lang=${rendered}"[^>]*aria-current="true"`));
	expect(body).toMatch(new RegExp(`href="\\?gate=0&amp;lang=${switchTo}"[^>]*>${label}</a`));
});

it.each(SEED_INVITATIONS)('loads the landing document from the $design.template template footer', (invitation) => {
	const { body } = render(GuestPage, {
		props: {
			data: { ...data, slug: invitation.slug, content: invitation.content, design: invitation.design, requestedLang: 'en' },
			params: { slug: invitation.slug },
			form: null
		}
	});
	expect(body).toMatch(/<a\b(?=[^>]*\bhref="\/")(?=[^>]*\bdata-sveltekit-reload(?=[\s=>]))[^>]*>Made with DearGather<\/a>/);
});
