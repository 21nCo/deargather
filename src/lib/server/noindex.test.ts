import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { invitations, rsvps } from './db/app-schema.ts';
import { getDb, type Db } from './db/client.ts';
import { migratedD1 } from './test-d1.ts';
import { createInvitation, deleteInvitation, findPublicInvitation, NOINDEX, publishInvitation, unpublishInvitation } from './invitations.ts';
import { GET as robots } from '../../routes/robots.txt/+server.ts';

// The routes read Worker bindings from `cloudflare:workers`. Under Vite the Cloudflare adapter
// serves it from the platform object it finds on globalThis when first loaded; tests supply their own.
const worker = vi.hoisted(() => {
	const platform = { env: {} as Record<string, unknown> };
	(globalThis as Record<string, unknown>).__sveltekit_cloudflare_platform = platform;
	return platform;
});
// Drawing the card needs the WebAssembly renderer; any bytes do here.
vi.mock('#lib/server/og-render.ts', () => ({ renderOgPng: async () => new Uint8Array([137, 80, 78, 71]) }));

const { load } = await import('../../routes/[slug]/+page.server.ts');
const { GET: ogImage } = await import('../../routes/[slug]/og.png/+server.ts');
const { GET: media } = await import('../../routes/media/[...key]/+server.ts');
const { GET: rsvpStatus, POST: submitRsvp } = await import('../../routes/[slug]/rsvp/+server.ts');

const SAMPLE = 'sample-meera-weds-karthik';
const US_SAMPLE = 'sample-avery-and-jordan';

async function publishedInvitation(): Promise<{ db: Db; id: string; slug: string }> {
	const d1 = await migratedD1();
	const db = getDb(d1);
	await d1.prepare("INSERT INTO authfn_users (id, primary_email, created_at, updated_at) VALUES ('u1', 'host@example.com', 0, 0)").bind().run();
	const row = await createInvitation(db, 'u1', { partner1: 'Ayesha', partner2: 'Joseph', date: '2027-03-01' });
	expect(await publishInvitation(db, row.id, 'u1')).toBe(true);
	return { db, id: row.id, slug: row.slug };
}

/** Runs the invitation page's load and returns its data and the headers it set. */
async function loadPage(db: Db | undefined, slug: string, headers: Record<string, string> = {}) {
	const event = {
		params: { slug },
		url: new URL(`https://deargather.test/${slug}?lang=en`),
		locals: { db },
		setHeaders: (h: Record<string, string>) => Object.assign(headers, h)
	};
	const data = (await load(event as never)) as { noindex: boolean };
	return { data, headers };
}

async function previewImage(db: Db | undefined, slug: string, version: string) {
	const event = { params: { slug }, url: new URL(`https://deargather.test/${slug}/og.png?v=${version}`), locals: { db }, fetch };
	return ogImage(event as never);
}

/** The image version the route redirects a stale `?v=` to. */
async function currentVersion(db: Db | undefined, slug: string): Promise<string> {
	const thrown: unknown = await previewImage(db, slug, 'old').catch((r: unknown) => r);
	const location = (thrown as { location?: string }).location;
	expect(location).toBeTypeOf('string');
	return new URL(location!, 'https://deargather.test').searchParams.get('v')!;
}

describe('finding the invitation at a public link', () => {
	it('serves published invitations as real and the built-in samples as samples', async () => {
		const d1 = await migratedD1();
		const db = getDb(d1);
		await d1.prepare("INSERT INTO authfn_users (id, primary_email, created_at, updated_at) VALUES ('u1', 'host@example.com', 0, 0)").bind().run();
		const row = await createInvitation(db, 'u1', { partner1: 'Ayesha', partner2: 'Joseph', date: '2027-03-01' });

		// A draft is not served at all.
		expect(await findPublicInvitation(db, row.slug)).toBeUndefined();
		expect(await publishInvitation(db, row.id, 'u1')).toBe(true);
		expect(await findPublicInvitation(db, row.slug)).toMatchObject({ id: row.id, slug: row.slug, sample: false });

		const sample = await findPublicInvitation(db, SAMPLE);
		expect(sample).toMatchObject({ slug: SAMPLE, sample: true });
		expect(sample?.id).toBeUndefined();
		// Without a database (local tooling), only samples are served.
		expect(await findPublicInvitation(undefined, SAMPLE)).toMatchObject({ sample: true });
		expect(await findPublicInvitation(undefined, row.slug)).toBeUndefined();

		expect(await unpublishInvitation(db, row.id, 'u1')).toBe(true);
		expect(await findPublicInvitation(db, row.slug)).toBeUndefined();
		expect(await findPublicInvitation(db, 'no-such-invitation')).toBeUndefined();
	});
});

describe('caching public invitation pages', () => {
	it('prevents caching a published page and returns 404 after deletion', async () => {
		const { db, id, slug } = await publishedInvitation();
		const { headers } = await loadPage(db, slug);
		expect(headers['cache-control']).toBe('private, no-store');

		expect(await deleteInvitation(db, id, 'u1')).toBe(true);
		const missingHeaders: Record<string, string> = {};
		await expect(loadPage(db, slug, missingHeaders)).rejects.toMatchObject({
			status: 404,
			body: { message: 'Invitation not found' }
		});
		expect(missingHeaders['cache-control']).toBe('private, no-store');
	});

	it('still allows caching built-in samples', async () => {
		const { headers } = await loadPage(undefined, SAMPLE);
		expect(headers['cache-control']).toBe('public, max-age=60, s-maxage=300');
	});
});

describe('keeping real invitations out of search', () => {
	beforeEach(() => {
		worker.env = {};
	});
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it('sends noindex on a published invitation page and asks the page for the meta tag', async () => {
		const { db, slug } = await publishedInvitation();
		const { data, headers } = await loadPage(db, slug);
		expect(headers['x-robots-tag']).toBe(NOINDEX);
		expect(data.noindex).toBe(true);
	});

	it('leaves the Indian sample indexable', async () => {
		const { db } = await publishedInvitation();
		const { data, headers } = await loadPage(db, SAMPLE);
		expect(headers['x-robots-tag']).toBeUndefined();
		expect(data.noindex).toBe(false);
	});

	it('serves the US sample and its preview image with noindex', async () => {
		const { db } = await publishedInvitation();
		const { data, headers } = await loadPage(db, US_SAMPLE);
		expect(headers['x-robots-tag']).toBe(NOINDEX);
		expect(data.noindex).toBe(true);

		const version = await currentVersion(db, US_SAMPLE);
		const fresh = await previewImage(db, US_SAMPLE, version);
		expect(fresh.headers.get('x-robots-tag')).toBe(NOINDEX);
		const stored = new Response('sample card', { headers: { 'content-type': 'image/png' } });
		vi.stubGlobal('caches', { default: { match: async () => stored.clone(), put: async () => {} } });
		const cached = await previewImage(db, US_SAMPLE, version);
		expect(cached.headers.get('x-robots-tag')).toBe(NOINDEX);
	});

	it.each([US_SAMPLE, 'indian-weddings'])('preserves an invitation published before reserving /%s', async (slug) => {
		const { db, id } = await publishedInvitation();
		await db.update(invitations).set({ slug }).where(eq(invitations.id, id));
		expect(await findPublicInvitation(db, slug)).toMatchObject({ id, sample: false, noindex: true });
		const { headers } = await loadPage(db, slug);
		expect(headers['cache-control']).toBe('private, no-store');

		const version = await currentVersion(db, slug);
		expect((await previewImage(db, slug, version)).status).toBe(200);

		const event = { params: { slug }, locals: { db }, cookies: { get: () => undefined } };
		const reply = await rsvpStatus(event as never);
		expect(await reply.json()).toMatchObject({ sample: false, own: null });
	});

	it('rejects replies to the US sample without writing data', async () => {
		const { db } = await publishedInvitation();
		const event = {
			params: { slug: US_SAMPLE },
			locals: { db },
			cookies: { get: () => undefined, set: vi.fn() },
			request: new Request(`https://example.test/${US_SAMPLE}/rsvp`, {
				method: 'POST',
				body: JSON.stringify({
					name: 'Riley', phone: '(312) 555-0139', region: 'US',
					events: { 'rehearsal-dinner': 1, ceremony: 1, 'cocktail-hour': 1, reception: 1 }
				})
			})
		};
		expect(await (await rsvpStatus(event as never)).json()).toMatchObject({ sample: true, own: null });
		const reply = await submitRsvp(event as never);
		expect(reply.status).toBe(403);
		expect(await reply.json()).toEqual({ ok: false, error: 'sample' });
		expect(event.cookies.set).not.toHaveBeenCalled();
		expect(await db.select().from(rsvps).all()).toEqual([]);
	});

	it('redirects an earlier sample link, its preview image and its RSVP status to the current sample', async () => {
		const { db } = await publishedInvitation();
		const thrown: unknown = await loadPage(db, 'karthik-weds-meera-floral').catch((r: unknown) => r);
		expect(thrown).toMatchObject({ status: 308, location: '/sample-meera-weds-karthik-floral?lang=en' });

		// Link previews shared with the earlier slug follow it too.
		const image: unknown = await previewImage(db, 'karthik-weds-meera', 'old').catch((r: unknown) => r);
		expect(image).toMatchObject({ status: 308, location: '/sample-meera-weds-karthik/og.png?v=old' });

		// A sample page opened before the rename still gets the sample's RSVP answers.
		const event = { params: { slug: 'karthik-weds-meera' }, locals: { db }, cookies: { get: () => undefined } };
		const reply = await rsvpStatus(event as never);
		expect(await reply.json()).toMatchObject({ sample: true, own: null });
	});

	it('sends noindex on a real invitation preview image, fresh or from the edge cache', async () => {
		const { db, slug } = await publishedInvitation();
		const version = await currentVersion(db, slug);

		const fresh = await previewImage(db, slug, version);
		expect(fresh.headers.get('x-robots-tag')).toBe(NOINDEX);

		// An image cached before the header existed.
		const stored = new Response('png', { headers: { 'content-type': 'image/png', 'cache-control': 'public, max-age=604800, immutable' } });
		vi.stubGlobal('caches', { default: { match: async () => stored.clone(), put: async () => {} } });
		const cached = await previewImage(db, slug, version);
		expect(cached.headers.get('x-robots-tag')).toBe(NOINDEX);
		expect(cached.headers.get('content-type')).toBe('image/png');
		expect(await cached.text()).toBe('png');
	});

	it('leaves the Indian sample preview image indexable', async () => {
		const fresh = await previewImage(undefined, SAMPLE, await currentVersion(undefined, SAMPLE));
		expect(fresh.headers.get('x-robots-tag')).toBeNull();
	});

	it('sends noindex on uploaded photos and music', async () => {
		const key = `inv/00000000-0000-4000-8000-000000000001/${'0'.repeat(32)}.jpg`;
		const object = { size: 3, httpEtag: '"test-etag"', body: new Blob(['jpg']).stream() };
		worker.env = { MEDIA: { head: async () => object, get: async () => object } };
		const response = await media({ params: { key }, request: new Request(`https://deargather.test/media/${key}`) } as never);
		expect(response.status).toBe(200);
		expect(response.headers.get('x-robots-tag')).toBe(NOINDEX);
		// The route answers every revalidation itself, weak validators included, so SvelteKit never
		// turns a 200 into its own 304 without the header.
		for (const validator of ['"test-etag"', 'W/"test-etag"']) {
			const revalidated = await media({
				params: { key },
				request: new Request(`https://deargather.test/media/${key}`, { headers: { 'if-none-match': validator } })
			} as never);
			expect(revalidated.status).toBe(304);
			expect(revalidated.headers.get('x-robots-tag')).toBe(NOINDEX);
		}
	});
});

describe('crawler paths to invitations', () => {
	const fsModule: string = 'node:fs';
	const fs = () =>
		import(/* @vite-ignore */ fsModule) as Promise<{
			readFileSync(path: string, enc: 'utf8'): string;
			existsSync(path: string): boolean;
		}>;

	it('points crawlers to the landing sitemap without serving an app sitemap', async () => {
		const { existsSync } = await fs();
		for (const path of ['static/sitemap.xml', 'src/routes/sitemap.xml']) expect(existsSync(path)).toBe(false);
		const response = await robots({ url: new URL('https://deargather.co/robots.txt') } as never);
		expect(await response.text()).toBe('User-agent: *\nDisallow:\n\nSitemap: https://deargather.co/sitemap.xml\n');
	});

	it('leaves the DearGather sitemap out of other hosts’ robots responses', async () => {
		const response = await robots({ url: new URL('https://invite.example.test/robots.txt') } as never);
		expect(await response.text()).toBe('User-agent: *\nDisallow:\n');
	});

	it('renders the robots meta tag when the page data asks for it', async () => {
		const { readFileSync } = await fs();
		expect(readFileSync('src/routes/[slug]/+page.svelte', 'utf8')).toMatch(
			/\{#if data\.noindex\}\s*<meta name="robots" content="noindex" \/>\s*\{\/if\}/
		);
	});
});
