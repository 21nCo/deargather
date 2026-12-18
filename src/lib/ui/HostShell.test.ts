import { createRawSnippet } from 'svelte';
import { render } from 'svelte/server';
import { expect, it } from 'vitest';
import HostShell from './HostShell.svelte';

const children = createRawSnippet(() => ({ render: () => '<div></div>' }));

it('loads the landing document when the signed-out logo is clicked', () => {
	const { body } = render(HostShell, { props: { children } });
	expect(body).toMatch(/<a\b[^>]*href="\/"[^>]*data-sveltekit-reload/);
});

it.each([{ email: undefined }, { email: 'host@example.test' }])('starts with a skip link to the main content (signed in: $email)', ({ email }) => {
	const { body } = render(HostShell, { props: { children, email } });
	const firstLink = body.match(/<a\b[^>]*>[^<]*/)?.[0];
	expect(firstLink).toMatch(/href="#main-content"[^>]*>Skip to main content/);
	expect(body).toMatch(/<main\b[^>]*id="main-content"[^>]*tabindex="-1"/);
});

it('keeps the signed-in logo as an app navigation to the dashboard', () => {
	const { body } = render(HostShell, { props: { children, email: 'host@example.test' } });
	const logo = body.match(/<a\b[^>]*href="\/dashboard"[^>]*>/)?.[0];
	expect(logo).toBeDefined();
	expect(logo).not.toContain('data-sveltekit-reload');
});

it('leaves the skip link out of the server render on pages that read the URL fragment', () => {
	const { body } = render(HostShell, { props: { children, fragmentLink: true } });
	expect(body).not.toContain('Skip to main content');
	expect(body).toMatch(/<main\b[^>]*id="main-content"/);
});
