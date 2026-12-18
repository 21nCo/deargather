import { readdirSync, readFileSync } from 'node:fs';
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import { SEED_INVITATIONS } from '#lib/server/seed.ts';
import { TEMPLATE_IDS } from '#lib/invitation/schema.ts';
import { templateComponent } from '../registry.ts';
import { responsiveImage, SEED_ORIGINAL_WIDTH, SEED_PHOTOS, SEED_WIDTHS } from './responsive.ts';

const seedDir = new URL('../../../../static/seed/', import.meta.url);

/** Width and height from a JPEG's start-of-frame marker. */
function jpegSize(bytes: Uint8Array): { width: number; height: number } {
	let i = 2;
	while (i < bytes.length) {
		const marker = bytes[i + 1];
		const length = (bytes[i + 2] << 8) | bytes[i + 3];
		if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
			return { height: (bytes[i + 5] << 8) | bytes[i + 6], width: (bytes[i + 7] << 8) | bytes[i + 8] };
		}
		i += 2 + length;
	}
	throw new Error('no frame');
}

describe('sample photo copies', () => {
	it('gives sample photos a srcset of their copies and the original', () => {
		expect(responsiveImage('/seed/couple-hero.jpg')).toEqual({
			srcset: '/seed/couple-hero-800w.jpg 800w, /seed/couple-hero-1200w.jpg 1200w, /seed/couple-hero.jpg 1600w',
			sizes: '100vw'
		});
	});

	it.each([
		// A portrait photo in a box that is taller still is drawn at the box's width.
		['portrait in a 4:5 box', '/seed/bride.jpg', { width: '13rem', boxAspect: 4 / 5 }, '13rem'],
		// A landscape photo covering a 4:5 box is drawn 1.875 times as wide as the box.
		['landscape in a 4:5 box', '/seed/gallery-1.jpg', { width: '100vw', boxAspect: 4 / 5 }, 'calc(100vw * 1.875)'],
		// A full-screen box: the photo is as wide as the viewport, or as its height allows when the viewport is narrower in shape.
		['full-screen hero', '/seed/couple-hero.jpg', { viewport: true, zoom: 1.14 }, '(min-aspect-ratio: 6667/10000) 114vw, 76vh'],
		// A box as wide as min(72vw, 19rem), written as a media query.
		['capped portrait', '/seed/bride.jpg', { width: { vw: 72, max: 19 }, boxAspect: 3 / 4.2 }, '(max-width: 26.389rem) 72vw, 19rem'],
		['capped landscape', '/seed/gallery-4.jpg', { width: { vw: 100, max: 28 }, boxAspect: 3 / 2 }, '(max-width: 28rem) 100vw, 28rem'],
		['capped, covered', '/seed/gallery-2.jpg', { width: { vw: 100, max: 22 }, boxAspect: 4 / 3 }, '(max-width: 22rem) 100vw, 22rem'],
		['landscape in a capped 4:5 box', '/seed/gallery-5.jpg', { width: { vw: 72, max: 19 }, boxAspect: 4 / 5 }, '(max-width: 26.389rem) calc(72vw * 1.875), calc(19rem * 1.875)'],
		['zoomed tile', '/seed/groom.jpg', { width: '50vw', boxAspect: 4 / 5, zoom: 1.04 }, 'calc(50vw * 1.04)']
	] as const)('sizes a %s by how the photo is drawn', (_, src, slot, sizes) => {
		expect(responsiveImage(src, slot).sizes).toBe(sizes);
	});

	it.each([undefined, '', '/media/inv/x/y.jpg', 'https://example.com/seed/bride.jpg', '/seed/unknown.jpg', '/seed/bride-800w.jpg', '/seed/../seed/bride.jpg'])(
		'leaves %s alone',
		(src) => expect(responsiveImage(src)).toEqual({})
	);

	it.each(Object.keys(SEED_PHOTOS))('has %s at every listed width, with the same shape as the original', (name) => {
		const original = jpegSize(readFileSync(new URL(`${name}.jpg`, seedDir)));
		expect(original.width).toBe(SEED_ORIGINAL_WIDTH);
		for (const w of SEED_WIDTHS) {
			const copy = jpegSize(readFileSync(new URL(`${name}-${w}w.jpg`, seedDir)));
			expect(copy.width).toBe(w);
			expect(Math.abs(copy.height / copy.width - original.height / original.width)).toBeLessThan(0.01);
		}
		// The shape the sizes are worked out from is the photo's own.
		expect(SEED_PHOTOS[name as keyof typeof SEED_PHOTOS]).toBeCloseTo(original.width / original.height, 2);
	});

	it('lists every photo in static/seed', () => {
		const photos = readdirSync(seedDir).filter((f) => f.endsWith('.jpg'));
		const expected = Object.keys(SEED_PHOTOS).flatMap((n) => [`${n}.jpg`, ...SEED_WIDTHS.map((w) => `${n}-${w}w.jpg`)]);
		expect(photos.toSorted()).toEqual(expected.toSorted());
	});

	it.each(TEMPLATE_IDS.flatMap((template) => SEED_INVITATIONS.map((s) => [template, s.slug, s] as const)))(
		'%s offers the copies for every sample photo on %s',
		(template, _slug, sample) => {
			const { body } = render(templateComponent(template), {
				props: { content: sample.content, design: { template, animations: 'none' }, lang: 'en', slug: sample.slug, hideLanguageSwitch: true }
			});
			const images = [...body.matchAll(/<img\b[^>]*>/g)].map((m) => m[0]).filter((tag) => /\bsrc="\/seed\//.test(tag))
				// Cinematic's countdown background is as tall as its text, so it keeps the original.
				.filter((tag) => !/class="cd-bg[ "]/.test(tag));
			expect(images.length).toBeGreaterThan(0);
			for (const tag of images) {
				const src = tag.match(/\bsrc="([^"]+)"/)![1];
				expect(tag, src).toContain(`srcset="${responsiveImage(src).srcset}"`);
				expect(tag, src).toMatch(/\bsizes="[^"]+"/);
			}
		}
	);
});
