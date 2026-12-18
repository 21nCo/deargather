import { readFileSync } from 'node:fs';
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import { ui } from '#lib/invitation/i18n.ts';
import { exactContrast } from '#lib/invitation/theme.ts';
import ManagePage from './+page.svelte';
import type { PageData } from './$types';

const data: PageData = { slug: 'asha-weds-ravi', lang: 'en', contacts: [{ name: 'Ravi', phone: '+919876543210' }], revision: null } as unknown as PageData;
const renderPage = (overrides: Partial<PageData> = {}, form: Record<string, unknown> | null = null) =>
	render(ManagePage, { props: { data: { ...data, ...overrides }, params: { slug: data.slug }, form } as never }).body;

describe('Manage your RSVP page', () => {
	// The page has no invitation template around it, so it sits on the root body background (#0c0a09).
	// Its host colours are readable only on the host surface, which it must draw itself.
	it.each([
		{ state: 'no reply on this browser', body: () => renderPage(), shows: [ui('rsvpNoDeviceReply', 'en'), 'Ravi'] },
		{ state: 'a reply to remove', body: () => renderPage({ revision: 'rev-1' }), shows: [ui('rsvpRemoveConfirm', 'en'), ui('rsvpRemove', 'en'), 'value="rev-1"'] },
		{ state: 'reply removed', body: () => renderPage({ revision: 'rev-1' }, { removed: true }), shows: [ui('rsvpRemoved', 'en')] },
		{ state: 'reply changed elsewhere', body: () => renderPage({ revision: 'rev-1' }, { changed: true }), shows: [ui('rsvpErrorChanged', 'en'), 'role="alert"'] }
	])('draws its own host background when showing $state', ({ body, shows }) => {
		const html = body().replace(/<!--.*?-->/gs, '').trim();
		for (const text of shows) expect(html).toContain(text);
		const wrapper = html.match(/^<div class="([^"]*)"/)?.[1].split(/\s+/) ?? [];
		expect(wrapper).toEqual(expect.arrayContaining(['host', 'bg-paper', 'text-ink', 'min-h-svh']));
		expect(html).toMatch(/^<div[^>]*>\s*<main\b/);
		expect(html.trimEnd()).toMatch(/<\/main>\s*<\/div>$/);
	});
});

describe('host colours the page uses', () => {
	// scripts/brand.mjs writes the pinned brand version's colours here before the tests run.
	const css = readFileSync(new URL('../../../../lib/brand/host.css', import.meta.url), 'utf8');
	const block = (start: number) => Object.fromEntries([...css.slice(start, css.indexOf('}', start)).matchAll(/--deargather-host-([a-z-]+):\s*(#[0-9a-f]{6})/gi)].map((m) => [m[1], m[2]]));
	const schemes = { light: block(css.indexOf(':root')), dark: block(css.indexOf('.host')) };

	it.each(Object.entries(schemes))('meet 4.5:1 in the %s scheme', (_, c) => {
		expect(Object.keys(c)).toEqual(expect.arrayContaining(['paper', 'card', 'ink', 'muted', 'danger']));
		// Text on the page background, text and the remove button inside the card, and the error message.
		for (const [text, surface] of [['ink', 'paper'], ['ink', 'card'], ['danger', 'card'], ['danger', 'paper'], ['muted', 'paper']]) {
			expect(exactContrast(c[text], c[surface]), `${text} on ${surface}`).toBeGreaterThanOrEqual(4.5);
		}
	});
});
