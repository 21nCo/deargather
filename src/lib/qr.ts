import { encode } from 'uqr';

export interface QrPath {
	/** Width and height in modules, including the quiet zone. */
	size: number;
	/** One SVG path that draws every dark module. */
	d: string;
}

/**
 * A QR code as a single SVG path (no {@html}). Medium error correction survives a printed
 * card being slightly scuffed; the 4-module quiet zone is what scanners expect.
 */
export function qrPath(text: string): QrPath {
	const { data, size } = encode(text, { ecc: 'M', border: 4 });
	let d = '';
	for (let y = 0; y < size; y++) {
		for (let x = 0; x < size; x++) {
			if (!data[y][x]) continue;
			// Merge horizontal runs into one rectangle.
			let run = 1;
			while (x + run < size && data[y][x + run]) run++;
			d += `M${x} ${y}h${run}v1h-${run}z`;
			x += run - 1;
		}
	}
	return { size, d };
}

/** A standalone SVG file for printing or saving. */
export function qrSvg({ size, d }: QrPath, px = 1024, dark = '#000', light = '#fff'): string {
	// Explicit width/height: Firefox can't draw an SVG without an intrinsic size onto a canvas.
	return `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges"><rect width="${size}" height="${size}" fill="${light}"/><path d="${d}" fill="${dark}"/></svg>`;
}
