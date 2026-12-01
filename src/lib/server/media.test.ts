import { describe, expect, it } from 'vitest';
import { contentTypeFor, etagMatches, isMediaKey, newMediaKey, parseRange, sniff } from './media.ts';
import { assetSchema, mediaSrc } from '../invitation/schema.ts';

const bytes = (...v: number[]) => new Uint8Array([...v, ...Array(16).fill(0)].slice(0, 16));
const text = (s: string) => new TextEncoder().encode(s.padEnd(16, '\0'));

describe('file type sniffing', () => {
	it('accepts the supported formats by their bytes', () => {
		expect(sniff(bytes(0xff, 0xd8, 0xff, 0xe0))?.ext).toBe('jpg');
		expect(sniff(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))?.ext).toBe('png');
		expect(sniff(text('RIFF\0\0\0\0WEBPVP8 '))?.ext).toBe('webp');
		expect(sniff(text('ID3\x04'))?.ext).toBe('mp3');
		expect(sniff(bytes(0xff, 0xfb, 0x90))?.ext).toBe('mp3');
		expect(sniff(text('\0\0\0\x20ftypM4A '))?.ext).toBe('m4a');
	});

	it('rejects everything else, whatever it claims to be', () => {
		for (const t of ['<svg xmlns=', '<!doctype html>', 'GIF89a', '%PDF-1.7', 'PK\x03\x04', '#!/bin/sh']) expect(sniff(text(t))).toBeNull();
		expect(sniff(text('\0\0\0\x20ftypqt  '))).toBeNull();
	});
});

describe('media keys', () => {
	it('creates and recognises only well-formed keys', () => {
		const id = '318766f2-7682-4f69-9cf3-c6aff5af7c3b';
		const key = newMediaKey(id, 'jpg');
		expect(isMediaKey(key)).toBe(true);
		expect(contentTypeFor(key)).toBe('image/jpeg');
		for (const bad of ['../secret', `inv/${id}/../../x.jpg`, `inv/${id}/abc.jpg`, `inv/${id}/${'a'.repeat(32)}.svg`, 'seed/x.jpg']) {
			expect(isMediaKey(bad)).toBe(false);
		}
	});
});

describe('revalidation', () => {
	it('matches strong, weak, listed and wildcard validators', () => {
		const etag = '"test-etag"';
		for (const header of ['"test-etag"', 'W/"test-etag"', '"other", W/"test-etag"', '*']) expect(etagMatches(header, etag)).toBe(true);
		for (const header of [null, '', '"other"', 'W/"other"', 'test-etag', '"before,*,after"', '"a,"test-etag']) {
			expect(etagMatches(header, etag)).toBe(false);
		}
		expect(etagMatches(' * ', etag)).toBe(true);
		expect(etagMatches('"a,b"', '"a,b"')).toBe(true);
		expect(etagMatches('"test-etag"', 'W/"test-etag"')).toBe(true);
	});
});

describe('byte ranges', () => {
	it('parses single ranges against the file size', () => {
		expect(parseRange(null, 100)).toBeNull();
		expect(parseRange('bytes=0-9', 100)).toEqual({ offset: 0, length: 10 });
		expect(parseRange('bytes=90-', 100)).toEqual({ offset: 90, length: 10 });
		expect(parseRange('bytes=-10', 100)).toEqual({ offset: 90, length: 10 });
		expect(parseRange('bytes=50-1000', 100)).toEqual({ offset: 50, length: 50 });
		expect(parseRange('bytes=100-', 100)).toBe('invalid');
		expect(parseRange('bytes=-0', 100)).toBe('invalid');
		expect(parseRange('bytes=0-1,5-6', 100)).toBeNull();
		expect(parseRange('items=0-1', 100)).toBeNull();
	});
});

describe('media sources in content', () => {
	it('allows same-site paths and https only', () => {
		for (const ok of ['/media/inv/x/y.jpg', '/seed/couple-hero.jpg', 'https://images.example.com/a.jpg']) expect(mediaSrc.safeParse(ok).success).toBe(true);
		for (const bad of ['javascript:alert(1)', 'data:image/svg+xml,<svg/>', '//evil.example/x.jpg', 'http://example.com/a.jpg', '/\\evil.example', 'media/x.jpg']) {
			expect(mediaSrc.safeParse(bad).success).toBe(false);
		}
		expect(assetSchema.safeParse({ src: 'javascript:alert(1)' }).success).toBe(false);
	});
});

describe('MP4 brands and photo header dimensions', () => {
	it('accepts only audio-only MP4 brands as M4A', () => {
		expect(sniff(text('\0\0\0\x20ftypavc1'))).toBeNull();
		expect(sniff(text('\0\0\0\x20ftypM4B '))?.ext).toBe('m4a');
	});

	it('reads photo dimensions from headers without decoding', async () => {
		const { imageSize } = await import('../editor/upload.ts');
		// PNG: signature + IHDR (width 4000, height 3000)
		const png = new Uint8Array(32);
		png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
		new DataView(png.buffer).setUint32(16, 4000);
		new DataView(png.buffer).setUint32(20, 3000);
		expect(imageSize(png)).toEqual({ width: 4000, height: 3000 });
		// JPEG: SOI, an APP0 segment, then SOF0 with height 6000 and width 8000
		const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x17, 0x70, 0x1f, 0x40, 0x03, 0, 0, 0, 0, 0, 0]);
		expect(imageSize(jpg)).toEqual({ width: 8000, height: 6000 });
		// WebP VP8X: canvas 1920×1080 stored minus one, little-endian 24-bit
		const webp = new Uint8Array(32);
		webp.set(new TextEncoder().encode('RIFF\0\0\0\0WEBPVP8X'));
		webp.set([0x7f, 0x07, 0x00, 0x37, 0x04, 0x00], 24);
		expect(imageSize(webp)).toEqual({ width: 1920, height: 1080 });
		expect(imageSize(new TextEncoder().encode('not an image at all'))).toBeNull();
	});
});

describe('JPEG dimensions beyond the first block', () => {
	it('finds JPEG dimensions behind large metadata blocks', async () => {
		const { preparePhoto } = await import('../editor/upload.ts');
		// SOI + five 65 KB APP1 segments (> 256 KB) + SOF0 claiming 16000×12000 (192 MP).
		const parts: number[][] = [[0xff, 0xd8]];
		for (let i = 0; i < 5; i++) parts.push([0xff, 0xe1, 0xff, 0xf0, ...new Array(0xfff0 - 2).fill(0)]);
		parts.push([0xff, 0xc0, 0x00, 0x11, 0x08, 0x2e, 0xe0, 0x3e, 0x80, 0x03, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
		const file = new File([new Uint8Array(parts.flat())], 'big.jpg', { type: 'image/jpeg' });
		await expect(preparePhoto(file)).rejects.toThrow(/too large/);
	});

	it('refuses a known image format whose size cannot be read', async () => {
		const { preparePhoto } = await import('../editor/upload.ts');
		const broken = new File([new Uint8Array([0xff, 0xd8, 0x00, 0x00, 0x00, 0x00])], 'x.jpg', { type: 'image/jpeg' });
		await expect(preparePhoto(broken)).rejects.toThrow(/could not be read/);
	});
});

describe('MP4 track inspection', () => {
	const box = (type: string, payload: number[]) => {
		const size = 8 + payload.length;
		return [size >>> 24, (size >> 16) & 255, (size >> 8) & 255, size & 255, ...new TextEncoder().encode(type), ...payload];
	};
	const hdlr = (handler: string) => box('hdlr', [0, 0, 0, 0, 0, 0, 0, 0, ...new TextEncoder().encode(handler), 0, 0, 0, 0]);
	const ftyp = (brand: string) => box('ftyp', [...new TextEncoder().encode(brand), 0, 0, 0, 0]);

	const trak = (handler: string) => box('trak', box('mdia', hdlr(handler)));

	it('accepts generic-brand MP4 audio and rejects MP4 with video', async () => {
		const { mp4AudioOnly } = await import('./media.ts');
		const audio = new Uint8Array([...ftyp('mp42'), ...box('moov', trak('soun'))]);
		expect(sniff(audio)?.ext).toBe('m4a');
		expect(mp4AudioOnly(audio)).toBe(true);
		const video = new Uint8Array([...ftyp('isom'), ...box('moov', [...trak('vide'), ...trak('soun')])]);
		expect(mp4AudioOnly(video)).toBe(false);
		expect(mp4AudioOnly(new Uint8Array([...ftyp('M4A '), ...box('free', [])]))).toBe(false);
	});

	it('ignores handler-like text in metadata and media data', async () => {
		const { mp4AudioOnly } = await import('./media.ts');
		const fake = [...new TextEncoder().encode('hdlr12345678vide')];
		const file = new Uint8Array([
			...ftyp('M4A '),
			...box('moov', [...trak('soun'), ...box('udta', box('meta', box('cmmt', fake)))]),
			...box('mdat', fake)
		]);
		expect(mp4AudioOnly(file)).toBe(true);
		// moov after mdat (common for recordings) is still found
		expect(mp4AudioOnly(new Uint8Array([...ftyp('mp42'), ...box('mdat', fake), ...box('moov', trak('soun'))]))).toBe(true);
	});

	it('fails closed when the structure is too large or malformed', async () => {
		const { mp4AudioOnly } = await import('./media.ts');
		const filler = Array.from({ length: 10_000 }, () => box('free', [])).flat();
		const padded = new Uint8Array([...ftyp('mp42'), ...box('moov', [...trak('soun'), ...filler, ...trak('vide')])]);
		expect(mp4AudioOnly(padded)).toBe(false);
		const truncated = new Uint8Array([...ftyp('mp42'), ...box('moov', trak('soun'))]).slice(0, -3);
		expect(mp4AudioOnly(truncated)).toBe(false);
	});

	it('says why an M4A was refused, and tolerates bytes after the track list', async () => {
		const { mp4Tracks } = await import('./media.ts');
		const ok = [...ftyp('mp42'), ...box('moov', trak('soun'))];
		expect(mp4Tracks(new Uint8Array([...ok, 0x54, 0x41, 0x47]))).toBe('audio');
		expect(mp4Tracks(new Uint8Array([...ftyp('mp42'), ...box('moov', trak('vide'))]))).toBe('video');
		expect(mp4Tracks(new Uint8Array([...ftyp('mp42'), ...box('moov', trak('text'))]))).toBe('silent');
		expect(mp4Tracks(new Uint8Array(ok).slice(0, -3))).toBe('unreadable');
		expect(mp4Tracks(new Uint8Array(ftyp('mp42')))).toBe('unreadable');
	});

	it('allows only chapter artwork referenced by a sound track', async () => {
		const { mp4Tracks } = await import('./media.ts');
		const u32 = (n: number) => [n >>> 24, (n >> 16) & 255, (n >> 8) & 255, n & 255];
		const tkhd = (id: number) => box('tkhd', [0, 0, 0, 0, ...u32(0), ...u32(0), ...u32(id), ...u32(0)]);
		const entry = (format: string) => box(format, [0, 0, 0, 0, 0, 0, 0, 0]);
		const stsd = (...formats: string[]) => box('stsd', [0, 0, 0, 0, ...u32(formats.length), ...formats.flatMap(entry)]);
		const soun = (id: number, chapters: number[] = []) =>
			box('trak', [...tkhd(id), ...(chapters.length ? box('tref', box('chap', chapters.flatMap(u32))) : []), ...box('mdia', hdlr('soun'))]);
		const stsz = (count: number) => box('stsz', [0, 0, 0, 0, ...u32(0), ...u32(count)]);
		const vide = (id: number, ...formats: string[]) => videN(id, 3, ...formats);
		const videN = (id: number, samples: number, ...formats: string[]) =>
			box('trak', [...tkhd(id), ...box('mdia', [...hdlr('vide'), ...box('minf', box('stbl', [...stsd(...formats), ...stsz(samples)]))])]);
		const file = (...traks: number[][]) => new Uint8Array([...ftyp('M4B '), ...box('moov', traks.flat())]);

		expect(mp4Tracks(file(soun(1, [2]), vide(2, 'jpeg')))).toBe('audio');
		expect(mp4Tracks(file(soun(1, [2]), vide(2, 'png ')))).toBe('audio');
		// Motion JPEG that no sound track names as chapters is video
		expect(mp4Tracks(file(soun(1), vide(2, 'jpeg')))).toBe('video');
		// referenced, but more than one format (jpeg then avc1) is video
		expect(mp4Tracks(file(soun(1, [2]), vide(2, 'jpeg', 'avc1')))).toBe('video');
		// referenced H.264 is video
		expect(mp4Tracks(file(soun(1, [2]), vide(2, 'avc1')))).toBe('video');
		// referenced Motion JPEG with many frames is video, not artwork
		expect(mp4Tracks(file(soun(1, [2]), videN(2, 501, 'jpeg')))).toBe('video');
		expect(mp4Tracks(file(soun(1, [2]), videN(2, 500, 'jpeg')))).toBe('audio');
		// fragmented files (mvex) and tracks declaring no samples get no exemption
		expect(mp4Tracks(file(soun(1, [2]), videN(2, 0, 'jpeg')))).toBe('video');
		expect(mp4Tracks(file(soun(1, [2]), videN(2, 3, 'jpeg'), box('mvex', [])))).toBe('video');
		// a vide track without a readable sample description is video
		expect(mp4Tracks(new Uint8Array([...ftyp('mp42'), ...box('moov', [...trak('soun'), ...trak('vide')])]))).toBe('video');
		// an absurd number of chapter references is refused before building them
		const many = Array.from({ length: 1001 }, (_, i) => i + 10);
		expect(mp4Tracks(file(soun(1, many), vide(2, 'jpeg')))).toBe('unreadable');
	});
});

describe('per-invitation storage quota', () => {
	// D1-shaped adapter over node:sqlite (statements run one at a time, like D1).
	async function fakeD1() {
		const sqliteModule: string = 'node:sqlite';
		const { DatabaseSync } = (await import(/* @vite-ignore */ sqliteModule)) as {
			DatabaseSync: new (path: string) => {
				exec(sql: string): void;
				prepare(sql: string): { get(...v: unknown[]): unknown; all(...v: unknown[]): unknown[]; run(...v: unknown[]): unknown };
			};
		};
		const sqlite = new DatabaseSync(':memory:');
		sqlite.exec(
			'CREATE TABLE media_files (key text PRIMARY KEY NOT NULL, invitation_id text NOT NULL, bytes integer NOT NULL, created_at integer NOT NULL)'
		);
		const bound = (sql: string, v: unknown[]) => ({
			first: async () => sqlite.prepare(sql).get(...v) ?? null,
			all: async () => ({ results: sqlite.prepare(sql).all(...v) }),
			run: async () => sqlite.prepare(sql).run(...v)
		});
		const db = {
			prepare: (sql: string) => ({ bind: (...v: unknown[]) => bound(sql, v) }),
			batch: async (stmts: { run: () => Promise<unknown> }[]) => {
				for (const s of stmts) await s.run();
			}
		};
		const count = () => sqlite.prepare('SELECT COUNT(*) AS n, COALESCE(SUM(bytes), 0) AS b FROM media_files').get();
		return { db: db as unknown as D1Database, sqlite, count };
	}
	const emptyBucket = { list: async () => ({ objects: [], truncated: false }), delete: async () => undefined } as unknown as R2Bucket;

	it('never goes over the limit, even for simultaneous uploads', async () => {
		const { reserveMedia, INVITATION_QUOTA } = await import('./media.ts');
		const { db, sqlite, count } = await fakeD1();
		const insert = sqlite.prepare('INSERT INTO media_files VALUES (?, ?, ?, ?)');
		for (let i = 0; i < INVITATION_QUOTA.files - 2; i++) insert.run(`inv/i/${i}`, 'i', 10, 0);
		const results = await Promise.all(Array.from({ length: 5 }, (_, i) => reserveMedia(db, emptyBucket, 'i', `inv/i/new-${i}`, 10)));
		expect(results.filter(Boolean)).toHaveLength(2);
		expect(count()).toEqual({ n: INVITATION_QUOTA.files, b: INVITATION_QUOTA.files * 10 });
		expect(await reserveMedia(db, emptyBucket, 'other', 'inv/other/x', INVITATION_QUOTA.bytes + 1)).toBe(false);
	});

	it('backfills rows for files stored before the table existed', async () => {
		const { reserveMedia } = await import('./media.ts');
		const { db, count } = await fakeD1();
		const bucket = {
			list: async () => ({ objects: [{ key: 'inv/j/old.jpg', size: 500, uploaded: new Date(0) }], truncated: false })
		} as unknown as R2Bucket;
		expect(await reserveMedia(db, bucket, 'j', 'inv/j/new.jpg', 100)).toBe(true);
		expect(count()).toEqual({ n: 2, b: 600 });
	});

	it('reclaims only week-old unused files, and repeating it changes nothing', async () => {
		const { reclaimUnusedMedia, releaseMedia } = await import('./media.ts');
		const { db, sqlite, count } = await fakeD1();
		const now = Date.parse('2027-01-10T12:00:00Z');
		const weekOld = now - 8 * 24 * 3600_000;
		const insert = sqlite.prepare('INSERT INTO media_files VALUES (?, ?, ?, ?)');
		insert.run('inv/i/a.jpg', 'i', 100, weekOld); // in the draft
		insert.run('inv/i/b.jpg', 'i', 200, weekOld); // only in the published version
		insert.run('inv/i/c.jpg', 'i', 300, weekOld); // unused → reclaimed
		insert.run('inv/i/d.mp3', 'i', 400, now - 3600_000); // unused but recent → kept
		insert.run('inv/i/e.jpg', 'i', 50, now); // reserved by an upload still in progress → kept
		const deleted: string[] = [];
		const bucket = { delete: async (keys: string[]) => void deleted.push(...keys) } as unknown as R2Bucket;
		const inUse = new Set(['/media/inv/i/a.jpg', '/media/inv/i/b.jpg']);
		const [first, second] = await Promise.all([
			reclaimUnusedMedia(bucket, db, 'i', inUse, now),
			reclaimUnusedMedia(bucket, db, 'i', inUse, now)
		]);
		expect(first + second).toBeGreaterThanOrEqual(1);
		expect(new Set(deleted)).toEqual(new Set(['inv/i/c.jpg']));
		expect(count()).toEqual({ n: 4, b: 750 });
		expect(await reclaimUnusedMedia(bucket, db, 'i', inUse, now)).toBe(0);
		await releaseMedia(db, 'inv/i/e.jpg');
		expect(count()).toEqual({ n: 3, b: 700 });
	});

	it('recognises references written as full URLs or with a query or fragment', async () => {
		const { referencedMedia } = await import('./media.ts');
		const id = '318766f2-7682-4f69-9cf3-c6aff5af7c3b';
		const key = (n: string) => `inv/${id}/${n.repeat(32)}.jpg`;
		const found = referencedMedia({
			cover: { src: `https://deargather.co/media/${key('a')}` },
			gallery: [{ src: `/media/${key('b')}?v=1` }, { src: `/media/${key('c')}#photo` }, { src: '/seed/gallery-1.jpg' }]
		});
		expect([...found].sort()).toEqual([`/media/${key('a')}`, `/media/${key('b')}`, `/media/${key('c')}`]);
	});
});
