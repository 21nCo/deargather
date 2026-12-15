/** Uploaded photos and music: type sniffing, storage keys and byte ranges. */

export type MediaKind = 'image' | 'audio';

export interface SniffedType {
	kind: MediaKind;
	ext: 'jpg' | 'png' | 'webp' | 'mp3' | 'm4a';
	contentType: string;
}

export const MAX_BYTES: Record<MediaKind, number> = {
	image: 8 * 1024 * 1024,
	audio: 12 * 1024 * 1024
};

const MP4_BRANDS = ['M4A ', 'M4B ', 'mp42', 'mp41', 'isom', 'iso2', 'dash'];

const startsWith = (b: Uint8Array, sig: number[], at = 0) => sig.every((v, i) => b[at + i] === v);
const ascii = (b: Uint8Array, from: number, to: number) => String.fromCharCode(...b.subarray(from, to));

/**
 * Identify a file from its first bytes. The browser's declared type is ignored: only these
 * formats are accepted, so nothing else (SVG, HTML, scripts) can be stored and served.
 */
export function sniff(head: Uint8Array): SniffedType | null {
	if (startsWith(head, [0xff, 0xd8, 0xff])) return { kind: 'image', ext: 'jpg', contentType: 'image/jpeg' };
	if (startsWith(head, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
		return { kind: 'image', ext: 'png', contentType: 'image/png' };
	if (ascii(head, 0, 4) === 'RIFF' && ascii(head, 8, 12) === 'WEBP')
		return { kind: 'image', ext: 'webp', contentType: 'image/webp' };
	// MP3: ID3 tag, or an MPEG audio frame sync (11 set bits) with layer III.
	if (ascii(head, 0, 3) === 'ID3') return { kind: 'audio', ext: 'mp3', contentType: 'audio/mpeg' };
	if (head[0] === 0xff && (head[1] & 0xe0) === 0xe0 && (head[1] & 0x06) === 0x02)
		return { kind: 'audio', ext: 'mp3', contentType: 'audio/mpeg' };
	// M4A/AAC in an MP4 container. Generic MP4 brands (mp42, isom, dash) are also used by video,
	// so the upload route additionally requires an audio track and no video track (mp4AudioOnly).
	if (ascii(head, 4, 8) === 'ftyp' && MP4_BRANDS.includes(ascii(head, 8, 12)))
		return { kind: 'audio', ext: 'm4a', contentType: 'audio/mp4' };
	return null;
}

interface Mp4Box {
	type: string;
	/** Start of the box payload (after the header). */
	start: number;
	/** End of the box (exclusive). */
	end: number;
}

/**
 * Child boxes in [from, to), following box sizes (32-bit, 64-bit and "to end"). Returns null
 * unless the whole range parses cleanly, so a malformed or oversized structure is rejected
 * rather than partly read (anything unread could hide a track).
 */
function mp4Boxes(b: Uint8Array, from: number, to: number): Mp4Box[] | null {
	const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
	const boxes: Mp4Box[] = [];
	let at = from;
	while (at < to) {
		if (boxes.length >= 10_000 || at + 8 > to) return null;
		let size = view.getUint32(at);
		const type = ascii(b, at + 4, at + 8);
		let header = 8;
		if (size === 1) {
			if (at + 16 > to) return null;
			size = Number(view.getBigUint64(at + 8));
			header = 16;
		} else if (size === 0) size = to - at;
		if (size < header || at + size > to) return null;
		boxes.push({ type, start: at + header, end: at + size });
		at += size;
	}
	return boxes;
}

export type Mp4Tracks = 'audio' | 'video' | 'silent' | 'unreadable';

/** More chapter references than this make a file unreadable (real files list a handful). */
const MAX_CHAPTER_REFS = 1000;
/** Chapter artwork holds one image per chapter; more samples than this is treated as video. */
const MAX_ARTWORK_SAMPLES = 500;

const viewOf = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);

/** The first child box of `type` inside `parent`, or undefined (also when unreadable). */
function childBox(bytes: Uint8Array, parent: Mp4Box | undefined, type: string): Mp4Box | undefined {
	return parent ? mp4Boxes(bytes, parent.start, parent.end)?.find((b) => b.type === type) : undefined;
}

/** The first top-level 'moov' box (the one players use); later bytes are not read. */
function findMoov(bytes: Uint8Array, view: DataView): Mp4Box | undefined {
	for (let at = 0, n = 0; at + 8 <= bytes.length && n < 10_000; n++) {
		let size = view.getUint32(at);
		let header = 8;
		if (size === 1) {
			if (at + 16 > bytes.length) return undefined;
			size = Number(view.getBigUint64(at + 8));
			header = 16;
		} else if (size === 0) size = bytes.length - at;
		if (size < header || at + size > bytes.length) return undefined;
		if (ascii(bytes, at + 4, at + 8) === 'moov') return { type: 'moov', start: at + header, end: at + size };
		at += size;
	}
	return undefined;
}

/**
 * What an MP4 file holds, read from the handler type of each track (moov → trak → mdia → hdlr).
 * Metadata and media payloads are skipped, so their contents can't be mistaken for handlers.
 * The top level is read only up to the first 'moov', so harmless bytes after it don't matter;
 * inside 'moov' everything must parse, or the file is 'unreadable'.
 */
export function mp4Tracks(bytes: Uint8Array): Mp4Tracks {
	const view = viewOf(bytes);
	const moov = findMoov(bytes, view);
	const children = moov && mp4Boxes(bytes, moov.start, moov.end);
	if (!children) return 'unreadable';

	type Track = { id: number | null; handler: string; mdia: Mp4Box };
	const tracks: Track[] = [];
	const chapterIds = new Set<number>();
	let chapterRefs = 0;
	for (const trak of children.filter((b) => b.type === 'trak')) {
		const mdia = childBox(bytes, trak, 'mdia');
		const hdlr = childBox(bytes, mdia, 'hdlr');
		// A track whose handler can't be read might be anything.
		if (!mdia || !hdlr || hdlr.start + 12 > hdlr.end) return 'unreadable';
		// hdlr payload: version+flags (4), pre_defined (4), handler_type (4)
		const handler = ascii(bytes, hdlr.start + 8, hdlr.start + 12);
		// tkhd: version (1) + flags (3), then track_ID at offset 12 (v0) or 20 (v1)
		const tkhd = childBox(bytes, trak, 'tkhd');
		let id: number | null = null;
		if (tkhd) {
			const at = tkhd.start + (bytes[tkhd.start] === 1 ? 20 : 12);
			if (at + 4 <= tkhd.end) id = view.getUint32(at);
		}
		// tref/chap: the track IDs this sound track uses as chapters (e.g. chapter artwork)
		const chap = handler === 'soun' ? childBox(bytes, childBox(bytes, trak, 'tref'), 'chap') : undefined;
		if (chap) {
			chapterRefs += Math.floor((chap.end - chap.start) / 4);
			if (chapterRefs > MAX_CHAPTER_REFS) return 'unreadable';
			for (let at = chap.start; at + 4 <= chap.end; at += 4) chapterIds.add(view.getUint32(at));
		}
		tracks.push({ id, handler, mdia });
	}

	// In a fragmented file ('mvex' in moov) samples live in later fragments, so a track's real
	// sample count can't be read here: no track gets the artwork exemption.
	const fragmented = children.some((b) => b.type === 'mvex');
	let sound = false;
	for (const t of tracks) {
		if (t.handler === 'soun') sound = true;
		if (t.handler !== 'vide') continue;
		// Only chapter artwork is allowed: a few still images that a sound track names as chapters.
		const isChapterArtwork =
			!fragmented && t.id !== null && chapterIds.has(t.id) && isStillImageTrack(bytes, view, t.mdia);
		if (!isChapterArtwork) return 'video';
	}
	return sound ? 'audio' : 'silent';
}

/**
 * True when a track (mdia → minf → stbl) has exactly one sample description, in JPEG or PNG,
 * and between 1 and MAX_ARTWORK_SAMPLES samples (a few chapter images, not a Motion JPEG video).
 */
function isStillImageTrack(bytes: Uint8Array, view: DataView, mdia: Mp4Box): boolean {
	const stbl = childBox(bytes, childBox(bytes, mdia, 'minf'), 'stbl');
	const stsd = childBox(bytes, stbl, 'stsd');
	const stsz = childBox(bytes, stbl, 'stsz');
	// stsd payload: version+flags (4), entry_count (4), then entries: [size 4][format 4]…
	if (!stsd || stsd.start + 16 > stsd.end) return false;
	if (view.getUint32(stsd.start + 4) !== 1) return false;
	const entrySize = view.getUint32(stsd.start + 8);
	if (entrySize < 8 || stsd.start + 8 + entrySize > stsd.end) return false;
	const format = ascii(bytes, stsd.start + 12, stsd.start + 16);
	if (format !== 'jpeg' && format !== 'png ') return false;
	// stsz payload: version+flags (4), sample_size (4), sample_count (4)
	if (!stsz || stsz.start + 12 > stsz.end) return false;
	const samples = view.getUint32(stsz.start + 8);
	return samples >= 1 && samples <= MAX_ARTWORK_SAMPLES;
}

/** True when an MP4 file has at least one sound track and no video track. */
export const mp4AudioOnly = (bytes: Uint8Array) => mp4Tracks(bytes) === 'audio';

const KEY_PATTERN = /^inv\/[0-9a-f-]{36}\/[0-9a-f]{32}\.(jpg|png|webp|mp3|m4a)$/;

export function newMediaKey(invitationId: string, ext: SniffedType['ext']): string {
	const rand = crypto.randomUUID().replaceAll('-', '');
	return `inv/${invitationId}/${rand}.${ext}`;
}

export function isMediaKey(key: string): boolean {
	return KEY_PATTERN.test(key);
}

export const mediaPath = (key: string) => `/media/${key}`;

/**
 * `If-None-Match` check with weak comparison (RFC 9110 §13.1.2): a lone `*`, or any listed tag equal to
 * `etag` once `W/` prefixes are ignored. Matching everything SvelteKit would also match keeps the route
 * answering 304 itself, with its own headers, instead of SvelteKit's stripped-down 304.
 */
export function etagMatches(ifNoneMatch: string | null, etag: string): boolean {
	if (!ifNoneMatch) return false;
	if (ifNoneMatch.trim() === '*') return true;
	const opaque = (tag: string) => tag.trim().replace(/^W\//, '');
	const target = opaque(etag);
	// Entity tags are quoted and can't contain quotes, so commas or `*` inside one are part of it.
	return (ifNoneMatch.match(/(?:W\/)?"[^"]*"/g) ?? []).some((tag) => opaque(tag) === target);
}

const TYPES: Record<string, string> = {
	jpg: 'image/jpeg',
	png: 'image/png',
	webp: 'image/webp',
	mp3: 'audio/mpeg',
	m4a: 'audio/mp4'
};
export const contentTypeFor = (key: string) => TYPES[key.split('.').pop() ?? ''] ?? 'application/octet-stream';

export type ByteRange = { offset: number; length: number };

/**
 * Parse a single "bytes=" range against a known size. Returns null for no/unsupported range
 * (serve the whole file) and 'invalid' for an unsatisfiable one (416).
 */
export function parseRange(header: string | null, size: number): ByteRange | null | 'invalid' {
	if (!header) return null;
	const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
	if (!m || (m[1] === '' && m[2] === '')) return null;
	let start: number;
	let end: number;
	if (m[1] === '') {
		const suffix = Number(m[2]);
		if (suffix === 0) return 'invalid';
		start = Math.max(0, size - suffix);
		end = size - 1;
	} else {
		start = Number(m[1]);
		end = m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1);
	}
	if (start >= size || end < start) return 'invalid';
	return { offset: start, length: end - start + 1 };
}

/** Storage allowed per invitation (photos are resized before upload, so this is generous). */
export const INVITATION_QUOTA = { files: 300, bytes: 250 * 1024 * 1024 };

/*
 * Every stored file has a row in media_files (key, invitation, bytes, created time). The quota
 * is computed from those rows, never kept as a running total, so concurrent or interrupted
 * operations can't make it drift: each step below is a single statement or idempotent.
 */

/** Rows for files stored before media_files existed: backfill once from the bucket. */
async function backfillFromBucket(db: D1Database, bucket: R2Bucket, invitationId: string): Promise<void> {
	const any = await db.prepare('SELECT 1 FROM media_files WHERE invitation_id = ?1 LIMIT 1').bind(invitationId).first();
	if (any) return;
	let cursor: string | undefined;
	do {
		const page = await bucket.list({ prefix: `inv/${invitationId}/`, cursor, limit: 1000 });
		const stmt = db.prepare(
			'INSERT OR IGNORE INTO media_files (key, invitation_id, bytes, created_at) VALUES (?1, ?2, ?3, ?4)'
		);
		if (page.objects.length) {
			await db.batch(page.objects.map((o) => stmt.bind(o.key, invitationId, o.size, o.uploaded.getTime())));
		}
		cursor = page.truncated ? page.cursor : undefined;
	} while (cursor);
}

/**
 * Reserve room for a file by recording it before it is stored. One INSERT … SELECT … WHERE
 * checks the invitation's file count and total size and adds the row atomically, so
 * simultaneous uploads can't all pass. Returns false when the invitation is full.
 */
export async function reserveMedia(
	db: D1Database,
	bucket: R2Bucket,
	invitationId: string,
	key: string,
	size: number,
	now = Date.now()
): Promise<boolean> {
	await backfillFromBucket(db, bucket, invitationId);
	const row = await db
		.prepare(
			`INSERT INTO media_files (key, invitation_id, bytes, created_at)
			 SELECT ?1, ?2, ?3, ?4
			 WHERE (SELECT COUNT(*) FROM media_files WHERE invitation_id = ?2) < ?5
			   AND (SELECT COALESCE(SUM(bytes), 0) FROM media_files WHERE invitation_id = ?2) + ?3 <= ?6
			 RETURNING key`
		)
		.bind(key, invitationId, size, now, INVITATION_QUOTA.files, INVITATION_QUOTA.bytes)
		.first();
	return !!row;
}

/** Forget a reserved file that wasn't kept. */
export async function releaseMedia(db: D1Database, key: string): Promise<void> {
	await db.prepare('DELETE FROM media_files WHERE key = ?1').bind(key).run();
}

/** Delete every file stored for an invitation, then its rows. Safe to repeat. */
export async function deleteInvitationMedia(bucket: R2Bucket, db: D1Database, invitationId: string): Promise<void> {
	let cursor: string | undefined;
	do {
		const page = await bucket.list({ prefix: `inv/${invitationId}/`, cursor, limit: 1000 });
		const keys = page.objects.map((o) => o.key);
		if (keys.length) await bucket.delete(keys);
		cursor = page.truncated ? page.cursor : undefined;
	} while (cursor);
	await db.prepare('DELETE FROM media_files WHERE invitation_id = ?1').bind(invitationId).run();
}

/**
 * Every uploaded file an invitation's content refers to, as canonical "/media/<key>" paths.
 * The key is found anywhere inside each string, so full URLs and paths with a query or
 * fragment count too (when unsure, a file is treated as in use, never as free).
 */
export function referencedMedia(...contents: unknown[]): Set<string> {
	const found = new Set<string>();
	const pattern = /\/media\/(inv\/[0-9a-f-]{36}\/[0-9a-f]{32}\.(?:jpg|png|webp|mp3|m4a))/g;
	const walk = (v: unknown) => {
		if (typeof v === 'string') {
			for (const m of v.matchAll(pattern)) found.add(mediaPath(m[1]));
		} else if (Array.isArray(v)) v.forEach(walk);
		else if (v && typeof v === 'object') Object.values(v).forEach(walk);
	};
	contents.forEach(walk);
	return found;
}

/**
 * Only files uploaded at least this long ago are reclaimed. Long enough that an editor which
 * couldn't save for a while (signed out, conflict, validation errors) never loses a photo it
 * still shows.
 */
const RECLAIM_MIN_AGE_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Delete files uploaded over a week ago (or `minAgeMs`; scheduled retention uses 30 days) that neither the draft nor the published version uses:
 * the stored objects first, then their rows by key. Repeating it, or two requests doing it at
 * once, deletes the same keys again and changes nothing else; an interrupted run is completed
 * by the next one. Returns how many files were freed.
 */
export async function reclaimUnusedMedia(
	bucket: R2Bucket,
	db: D1Database,
	invitationId: string,
	inUse: Set<string>,
	now = Date.now(),
	minAgeMs = RECLAIM_MIN_AGE_MS
): Promise<number> {
	const { results } = await db
		.prepare('SELECT key FROM media_files WHERE invitation_id = ?1 AND created_at <= ?2')
		.bind(invitationId, now - minAgeMs)
		.all<{ key: string }>();
	const unused = results.map((r) => r.key).filter((key) => !inUse.has(mediaPath(key)));
	for (let i = 0; i < unused.length; i += 500) {
		const keys = unused.slice(i, i + 500);
		await bucket.delete(keys);
		// One statement per chunk: a Worker has a limited number of D1 queries per request.
		await db.prepare('DELETE FROM media_files WHERE key IN (SELECT value FROM json_each(?1))').bind(JSON.stringify(keys)).run();
	}
	return unused.length;
}
