/**
 * The sample photos in static/seed are 1600 px wide. Each also has smaller copies (`<name>-800w.jpg`,
 * `<name>-1200w.jpg`, see static/seed/CREDITS.md), so a phone downloads one about its screen's width instead of the
 * original; wider screens still get the original. Other photos (host uploads) have no copies and are unchanged.
 */
export const SEED_PHOTOS = [
	'bride',
	'couple-hero',
	'gallery-1',
	'gallery-2',
	'gallery-3',
	'gallery-4',
	'gallery-5',
	'gallery-6',
	'groom',
	'us-wedding-reception'
] as const;
export const SEED_WIDTHS = [800, 1200] as const;
export const SEED_ORIGINAL_WIDTH = 1600;

const SEED = new Set<string>(SEED_PHOTOS);

/** `srcset` and `sizes` for an <img> showing `src`, or nothing when the photo has no smaller copies. */
export function responsiveImage(src: string | undefined): { srcset?: string; sizes?: string } {
	const name = src?.match(/^\/seed\/([a-z0-9-]+)\.jpg$/)?.[1];
	if (!name || !SEED.has(name)) return {};
	const copies = SEED_WIDTHS.map((w) => `/seed/${name}-${w}w.jpg ${w}w`);
	// The browser picks the smallest copy at least as wide as the viewport times its pixel density.
	return { srcset: [...copies, `${src} ${SEED_ORIGINAL_WIDTH}w`].join(', '), sizes: '100vw' };
}
