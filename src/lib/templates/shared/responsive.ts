/**
 * The sample photos in static/seed are 1600 px wide. Each also has smaller copies (`<name>-800w.jpg`,
 * `<name>-1200w.jpg`, see static/seed/CREDITS.md), so a phone downloads one sized for how the photo is drawn instead of
 * the original. Other photos (host uploads) have no copies and are unchanged.
 */
const PORTRAIT = 2 / 3;
const LANDSCAPE = 1600 / 1067;
/** Each sample photo with its shape (width / height). */
export const SEED_PHOTOS = {
	bride: PORTRAIT,
	'couple-hero': PORTRAIT,
	'gallery-1': LANDSCAPE,
	'gallery-2': PORTRAIT,
	'gallery-3': PORTRAIT,
	'gallery-4': LANDSCAPE,
	'gallery-5': LANDSCAPE,
	'gallery-6': PORTRAIT,
	groom: PORTRAIT,
	'us-wedding-reception': LANDSCAPE
} as const satisfies Record<string, number>;
export const SEED_WIDTHS = [800, 1200] as const;
export const SEED_ORIGINAL_WIDTH = 1600;

/**
 * How a template draws a photo, so the browser can pick a copy at least as wide as the drawn photo. With
 * `object-fit: cover` a photo wider in shape than its box is drawn wider than the box, so the box alone isn't enough.
 * - `width`: the box's width: a CSS length, or `{ vw, max }` for `min(<vw>vw, <max>rem)` (written as a media query,
 *   which every browser and its early preload scanner can read, unlike min()). Larger is safe, only less is saved.
 * - `boxAspect`: the box's shape (width / height) when it has a fixed one and the photo covers it.
 * - `viewport`: instead of `width` and `boxAspect`, the box is the whole viewport (a full-screen hero), also written
 *   as a media query.
 * - `zoom`: a CSS scale the photo is drawn at.
 * Without `boxAspect` the photo is drawn at most `width` wide (contained, or its natural shape).
 */
export type ImageSlot =
	| { width: string | { vw: number; max: number }; boxAspect?: number; zoom?: number; viewport?: never }
	| { viewport: true; zoom?: number; width?: never; boxAspect?: never };

export const FULL_WIDTH: ImageSlot = { width: '100vw' };

// Rounded up (allowing for floating-point noise), so the browser never picks a copy narrower than the drawn photo.
const up = (n: number) => Math.ceil(n * 1000 - 1e-6) / 1000;
const length = (value: number, unit: string, factor: number) => (factor === 1 ? `${value}${unit}` : `calc(${value}${unit} * ${factor})`);

/** `srcset` and `sizes` for an <img> showing `src` in `slot`, or nothing when the photo has no smaller copies. */
export function responsiveImage(src: string | undefined, slot: ImageSlot = FULL_WIDTH): { srcset?: string; sizes?: string } {
	const name = src?.match(/^\/seed\/([a-z0-9-]+)\.jpg$/)?.[1];
	if (!name || !Object.hasOwn(SEED_PHOTOS, name)) return {};
	const aspect = SEED_PHOTOS[name as keyof typeof SEED_PHOTOS];
	const zoom = slot.zoom ?? 1;
	const copies = SEED_WIDTHS.map((w) => `/seed/${name}-${w}w.jpg ${w}w`);
	const srcset = [...copies, `${src} ${SEED_ORIGINAL_WIDTH}w`].join(', ');
	if (slot.viewport) {
		// A viewport wider in shape than the photo draws it at the viewport's width; a narrower one at its height.
		const ratio = `${Math.round(aspect * 10000)}/10000`;
		return { srcset, sizes: `(min-aspect-ratio: ${ratio}) ${length(up(100 * zoom), 'vw', 1)}, ${length(up(100 * aspect * zoom), 'vh', 1)}` };
	}
	const factor = up(Math.max(1, slot.boxAspect ? aspect / slot.boxAspect : 1) * zoom);
	if (typeof slot.width === 'string') {
		return { srcset, sizes: factor === 1 ? slot.width : `calc(${slot.width} * ${factor})` };
	}
	// min(<vw>vw, <max>rem): the viewport share up to the width where it reaches the cap, then the cap.
	const { vw, max } = slot.width;
	return { srcset, sizes: `(max-width: ${up((max * 100) / vw)}rem) ${length(vw, 'vw', factor)}, ${length(max, 'rem', factor)}` };
}
