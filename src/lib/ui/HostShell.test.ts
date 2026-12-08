import { createRawSnippet } from 'svelte';
import { render } from 'svelte/server';
import { expect, it } from 'vitest';
import HostShell from './HostShell.svelte';

const children = createRawSnippet(() => ({ render: () => '<div></div>' }));

it('loads the landing document when the signed-out logo is clicked', () => {
	const { body } = render(HostShell, { props: { children } });
	expect(body).toMatch(/<a\b[^>]*href="\/"[^>]*data-sveltekit-reload/);
});

it('keeps the signed-in logo as an app navigation to the dashboard', () => {
	const { body } = render(HostShell, { props: { children, email: 'host@example.test' } });
	const logo = body.match(/<a\b[^>]*href="\/dashboard"[^>]*>/)?.[0];
	expect(logo).toBeDefined();
	expect(logo).not.toContain('data-sveltekit-reload');
});
