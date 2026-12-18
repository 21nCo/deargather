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
 * - `width`: the box's width as a CSS length (at most this wide; larger is safe, only less is saved).
 * - `boxAspect`: the box's shape (width / height) when it has a fixed one and the photo covers it.
 * - `height`: instead of `boxAspect`, the box's height as a CSS length, for boxes sized by the viewport.
 * - `maxHeight`: for a contained photo (`object-fit: contain`, natural size capped by `width` and this height), so it is
 *   drawn no wider than either allows or than the original.
 * - `zoom`: a CSS scale the photo is drawn at.
 * Without `boxAspect` or `height` the photo is drawn at most `width` wide (contained, or its natural shape).
 */
export interface ImageSlot {
	width: string;
	boxAspect?: number;
	height?: string;
	maxHeight?: string;
	zoom?: number;
}

export const FULL_WIDTH: ImageSlot = { width: '100vw' };

// Rounded up, so the browser never picks a copy narrower than the drawn photo.
const round = (n: number) => Math.ceil(n * 1000) / 1000;

/** `srcset` and `sizes` for an <img> showing `src` in `slot`, or nothing when the photo has no smaller copies. */
export function responsiveImage(src: string | undefined, slot: ImageSlot = FULL_WIDTH): { srcset?: string; sizes?: string } {
	const name = src?.match(/^\/seed\/([a-z0-9-]+)\.jpg$/)?.[1];
	if (!name || !Object.hasOwn(SEED_PHOTOS, name)) return {};
	const aspect = SEED_PHOTOS[name as keyof typeof SEED_PHOTOS];
	const zoom = slot.zoom ?? 1;
	let drawn: string;
	if (slot.height) drawn = `max(${slot.width}, ${slot.height} * ${round(aspect)})`;
	else if (slot.maxHeight) drawn = `min(${slot.width}, ${slot.maxHeight} * ${round(aspect)}, ${SEED_ORIGINAL_WIDTH}px)`;
	else {
		const factor = round(Math.max(1, slot.boxAspect ? aspect / slot.boxAspect : 1));
		drawn = factor === 1 ? slot.width : `${slot.width} * ${factor}`;
	}
	let sizes = zoom === 1 && !/[*(]/.test(drawn) ? drawn : `calc(${drawn}${zoom === 1 ? '' : ` * ${zoom}`})`;
	// A browser that can't read min() or max() here (Safari before 26.4) skips the entry and takes the original's width.
	if (/\b(min|max)\(/.test(sizes)) sizes += `, ${SEED_ORIGINAL_WIDTH}px`;
	const copies = SEED_WIDTHS.map((w) => `/seed/${name}-${w}w.jpg ${w}w`);
	return { srcset: [...copies, `${src} ${SEED_ORIGINAL_WIDTH}w`].join(', '), sizes };
}
