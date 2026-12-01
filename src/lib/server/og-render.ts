/**
 * Renders an OG card to PNG with satori (layout → SVG) and resvg (SVG → PNG), both WebAssembly.
 * They are imported on first use: SvelteKit's build loads route modules in Node to analyse them,
 * and Node cannot load these workerd-flavoured wasm imports.
 */
import cinzel from '@fontsource/cinzel/files/cinzel-latin-400-normal.woff?url';
import cormorant from '@fontsource/cormorant-garamond/files/cormorant-garamond-latin-400-normal.woff?url';
import cormorantItalic from '@fontsource/cormorant-garamond/files/cormorant-garamond-latin-400-italic.woff?url';
import pinyon from '@fontsource/pinyon-script/files/pinyon-script-latin-400-normal.woff?url';
import yatra from '@fontsource/yatra-one/files/yatra-one-latin-400-normal.woff?url';
import { OG_HEIGHT, OG_WIDTH, type OgCard, type OgFont } from './og.ts';

const FONT_FILES: Record<OgFont, { url: string; name: string; style: 'normal' | 'italic' }> = {
	cinzel: { url: cinzel, name: 'Cinzel', style: 'normal' },
	cormorant: { url: cormorant, name: 'Cormorant', style: 'normal' },
	'cormorant-italic': { url: cormorantItalic, name: 'Cormorant', style: 'italic' },
	pinyon: { url: pinyon, name: 'Pinyon Script', style: 'normal' },
	yatra: { url: yatra, name: 'Yatra One', style: 'normal' }
};

/**
 * Font files are part of the build, so each one is downloaded once per isolate. Only finished
 * downloads are shared: a request never waits on a fetch another request started (in Workers
 * that can hang if the other request is cancelled).
 */
const fontData = new Map<OgFont, ArrayBuffer>();

async function loadFont(f: OgFont, fetch: typeof globalThis.fetch): Promise<ArrayBuffer> {
	const cached = fontData.get(f);
	if (cached) return cached;
	const r = await fetch(FONT_FILES[f].url);
	if (!r.ok) throw new Error(`font ${f}: HTTP ${r.status}`);
	const data = await r.arrayBuffer();
	fontData.set(f, data);
	return data;
}

/** `fetch` must resolve the app's own asset URLs (SvelteKit's event.fetch does). */
export async function renderOgPng(card: OgCard, fetch: typeof globalThis.fetch): Promise<Uint8Array> {
	const [{ satori }, { Resvg }, ...data] = await Promise.all([
		import('@cf-wasm/satori/workerd'),
		import('@cf-wasm/resvg/legacy/workerd'),
		...card.fonts.map((f) => loadFont(f, fetch))
	]);
	const fonts = card.fonts.map((f, i) => ({
		name: FONT_FILES[f].name,
		data: data[i] as ArrayBuffer,
		weight: 400 as const,
		style: FONT_FILES[f].style
	}));
	const svg = await satori(card.node as never, { width: OG_WIDTH, height: OG_HEIGHT, fonts });
	// resvg's WebAssembly memory isn't garbage-collected: free both objects explicitly.
	const resvg = new Resvg(svg);
	try {
		const image = resvg.render();
		try {
			return image.asPng();
		} finally {
			image.free();
		}
	} finally {
		resvg.free();
	}
}
