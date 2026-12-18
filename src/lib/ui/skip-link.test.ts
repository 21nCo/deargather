import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRawSnippet } from 'svelte';
import { render } from 'svelte/server';
import { expect, it } from 'vitest';
import LegalPage from './LegalPage.svelte';

const src = fileURLToPath(new URL('../..', import.meta.url));
const files = (dir: string) => (readdirSync(join(src, dir), { recursive: true }) as string[]).map((f) => join(dir, f)).filter((f) => f.endsWith('.svelte'));

it('puts a skip link first on the legal pages', () => {
	const children = createRawSnippet(() => ({ render: () => '<p>Text</p>' }));
	const { body } = render(LegalPage, { props: { title: 'Terms', effective: '1 January 2027', children } });
	expect(body.match(/<a\b[^>]*>[^<]*/)?.[0]).toMatch(/href="#main-content"[^>]*>Skip to main content/);
	expect(body).toMatch(/<main\b[^>]*id="main-content"[^>]*tabindex="-1"/);
});

// Host pages draw their own host surface and `<main>`. Invitation pages (under [slug]) are in the guest's language and
// keep their own layout.
it('every host page with its own <main> has the skip link and its target', () => {
	const hostPages = [...files('routes'), ...files('lib/ui')]
		.filter((f) => !f.startsWith(join('routes', '[slug]')))
		.filter((f) => {
			const text = readFileSync(join(src, f), 'utf8');
			return /<main\b/.test(text) && /class="(landing )?host\b/.test(text);
		});
	expect(hostPages.map((f) => relative('.', f))).toEqual(
		expect.arrayContaining([join('lib', 'ui', 'HostShell.svelte'), join('lib', 'ui', 'LegalPage.svelte'), join('routes', 'security', '+page.svelte')])
	);
	for (const f of hostPages) {
		const text = readFileSync(join(src, f), 'utf8');
		expect(text, f).toContain('<SkipLink />');
		expect(text, f).toMatch(/<main id=\{MAIN_ID\} tabindex="-1"/);
	}
});
