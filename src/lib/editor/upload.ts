/** Browser-side helpers for uploading photos and music from the editor. */

const MAX_EDGE = 2000;
const JPEG_QUALITY = 0.85;
/** Larger photos would need hundreds of MB to decode on a phone. */
export const MAX_PHOTO_PIXELS = 50_000_000;
/** Formats whose size we can't read from the header (e.g. HEIC) are only tried below this. */
const MAX_UNKNOWN_BYTES = 15 * 1024 * 1024;

/** Width and height from a JPEG, PNG or WebP header, without decoding the image. */
export function imageSize(b: Uint8Array): { width: number; height: number } | null {
	const u16 = (i: number) => (b[i] << 8) | b[i + 1];
	const le16 = (i: number) => b[i] | (b[i + 1] << 8);
	const le24 = (i: number) => b[i] | (b[i + 1] << 8) | (b[i + 2] << 16);
	const u32 = (i: number) => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
	const str = (i: number, n: number) => String.fromCharCode(...b.subarray(i, i + n));
	// PNG: IHDR is the first chunk.
	if (b[0] === 0x89 && str(1, 3) === 'PNG') return { width: u32(16), height: u32(20) };
	// WebP: VP8 (lossy), VP8L (lossless) or VP8X (extended).
	if (str(0, 4) === 'RIFF' && str(8, 4) === 'WEBP') {
		const chunk = str(12, 4);
		if (chunk === 'VP8 ') return { width: le16(26) & 0x3fff, height: le16(28) & 0x3fff };
		if (chunk === 'VP8L') {
			const bits = b[21] | (b[22] << 8) | (b[23] << 16) | (b[24] << 24);
			return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
		}
		if (chunk === 'VP8X') return { width: le24(24) + 1, height: le24(27) + 1 };
		return null;
	}
	// JPEG: walk segments to the first start-of-frame marker.
	if (b[0] === 0xff && b[1] === 0xd8) {
		let i = 2;
		while (i + 9 < b.length) {
			if (b[i] !== 0xff) return null;
			const marker = b[i + 1];
			if (marker === 0xff) {
				i++;
				continue;
			}
			const len = u16(i + 2);
			if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
				return { height: u16(i + 5), width: u16(i + 7) };
			}
			i += 2 + len;
		}
	}
	return null;
}

/**
 * JPEG dimensions found by walking segment headers through the whole file (reading only a
 * few bytes per segment), so large metadata blocks before the frame header can't hide it.
 */
async function jpegSizeFromFile(file: Blob): Promise<{ width: number; height: number } | null> {
	const read = async (at: number, n: number) => new Uint8Array(await file.slice(at, at + n).arrayBuffer());
	let at = 2;
	for (let i = 0; i < 1000 && at + 4 <= file.size; i++) {
		const h = await read(at, 9);
		if (h[0] !== 0xff) return null;
		const marker = h[1];
		if (marker === 0xff) {
			at++;
			continue;
		}
		if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
			return { height: (h[5] << 8) | h[6], width: (h[7] << 8) | h[8] };
		}
		if (marker === 0xd9 || marker === 0xda) return null; // end of image / scan data before any frame
		at += 2 + ((h[2] << 8) | h[3]);
	}
	return null;
}

const looksLikeKnownImage = (b: Uint8Array) =>
	(b[0] === 0xff && b[1] === 0xd8) ||
	(b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) ||
	String.fromCharCode(...b.subarray(0, 4)) === 'RIFF';

/**
 * Downscale a photo to at most 2000px on its longer edge and re-encode it as JPEG on a white
 * background. Keeps invitations fast on mobile data and drops camera metadata (EXIF location).
 * The size is checked from the file header first so a huge photo can't exhaust a phone's memory.
 */
export async function preparePhoto(file: File): Promise<Blob> {
	const head = new Uint8Array(await file.slice(0, 256 * 1024).arrayBuffer());
	let size = imageSize(head);
	if (!size && head[0] === 0xff && head[1] === 0xd8) size = await jpegSizeFromFile(file);
	// A JPEG, PNG or WebP whose size can't be read is refused rather than decoded blind.
	if (!size && looksLikeKnownImage(head)) throw new Error('This photo could not be read. Export it again as a JPG and try once more.');
	if (size && size.width * size.height > MAX_PHOTO_PIXELS) {
		throw new Error('This photo is too large (over 50 megapixels). Export a smaller copy and try again.');
	}
	if (!size && file.size > MAX_UNKNOWN_BYTES) throw new Error('This photo is too large. Use a JPG or PNG under 15 MB.');

	// Decode at full size (the header check above bounds memory): resize hints from the header
	// would ignore EXIF rotation and could squash rotated photos.
	let bitmap: ImageBitmap;
	try {
		bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
	} catch {
		throw new Error('This photo format can’t be read here. Use a JPG or PNG.');
	}
	const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
	const width = Math.max(1, Math.round(bitmap.width * scale));
	const height = Math.max(1, Math.round(bitmap.height * scale));
	const canvas = document.createElement('canvas');
	canvas.width = width;
	canvas.height = height;
	const ctx = canvas.getContext('2d');
	if (!ctx) throw new Error('Could not prepare the photo.');
	// JPEG has no transparency: paint white so transparent areas don't turn black.
	ctx.fillStyle = '#ffffff';
	ctx.fillRect(0, 0, width, height);
	ctx.drawImage(bitmap, 0, 0, width, height);
	bitmap.close();
	const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY));
	if (!blob) throw new Error('Could not prepare the photo.');
	return blob;
}

export interface Uploaded {
	src: string;
	kind: 'image' | 'audio';
}

export async function uploadMedia(
	invitationId: string,
	body: Blob,
	kind: 'image' | 'audio',
	signal?: AbortSignal
): Promise<Uploaded> {
	let res: Response;
	try {
		res = await fetch(`/api/invitations/${invitationId}/media?kind=${kind}`, { method: 'POST', body, signal });
	} catch (err) {
		if ((err as Error).name === 'AbortError') throw err;
		throw new Error('Upload failed. Check your connection and try again.');
	}
	const json = (await res.json().catch(() => null)) as { src?: string; kind?: Uploaded['kind']; error?: string; message?: string } | null;
	if (res.ok && json?.src && json.kind === kind) return { src: json.src, kind: json.kind };
	throw new Error(json?.error ?? json?.message ?? `Upload failed (${res.status}).`);
}

export const MUSIC_MAX_BYTES = 12 * 1024 * 1024;

/**
 * Tracks uploads in progress for the editor: leaving waits for them (or warns), and closing
 * the editor aborts them so nothing is uploaded on behalf of a page that is gone.
 */
export class UploadTracker {
	#pending = new Set<Promise<unknown>>();
	#controller = new AbortController();
	count = 0;
	onchange: (count: number) => void = () => {};

	get signal() {
		return this.#controller.signal;
	}

	track<T>(p: Promise<T>): Promise<T> {
		this.#pending.add(p);
		this.onchange(++this.count);
		const done = () => {
			this.#pending.delete(p);
			this.onchange(--this.count);
		};
		p.then(done, done);
		return p;
	}

	async settled(): Promise<void> {
		while (this.#pending.size) await Promise.allSettled([...this.#pending]);
	}

	abort() {
		this.#controller.abort();
	}
}
