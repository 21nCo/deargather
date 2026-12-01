import type { Db } from './db/client.ts';
import { getOwnedInvitation } from './invitations.ts';
import {
	MAX_BYTES,
	mediaPath,
	mp4Tracks,
	newMediaKey,
	reclaimUnusedMedia,
	referencedMedia,
	releaseMedia,
	reserveMedia,
	sniff,
	type MediaKind
} from './media.ts';

export type StoreResult =
	| { ok: true; src: string; kind: MediaKind; bytes: number }
	| { ok: false; status: number; error: string };

/**
 * Check and store one photo or music file for an invitation the owner has: type by its bytes,
 * the kind the caller expects, size, the per-invitation quota (reclaiming old unused files when
 * full), and cleanup if the invitation is deleted meanwhile. Used by the editor and by agents.
 */
export async function storeMedia(opts: {
	db: Db;
	d1: D1Database;
	bucket: R2Bucket;
	invitationId: string;
	ownerId: string;
	bytes: Uint8Array;
	expected: MediaKind;
}): Promise<StoreResult> {
	const { db, d1, bucket, invitationId, ownerId, bytes, expected } = opts;
	const type = sniff(bytes.subarray(0, 16));
	if (!type) return { ok: false, status: 415, error: 'Use a JPG, PNG or WebP photo, or an MP3 or M4A music file.' };
	// Refuse a wrong pick before storing anything (e.g. a photo chosen as music).
	if (type.kind !== expected) {
		return { ok: false, status: 415, error: expected === 'image' ? 'That file is not a JPG, PNG or WebP photo.' : 'That file is not an MP3 or M4A.' };
	}
	if (type.ext === 'm4a') {
		const tracks = mp4Tracks(bytes);
		const problem =
			tracks === 'video'
				? 'That file has video in it. Use an MP3 or M4A audio file.'
				: tracks === 'silent'
					? 'That file has no sound in it. Use an MP3 or M4A audio file.'
					: tracks === 'unreadable'
						? 'This music file could not be read. Export it again as an MP3 or M4A.'
						: null;
		if (problem) return { ok: false, status: 415, error: problem };
	}
	if (bytes.byteLength > MAX_BYTES[type.kind]) {
		return { ok: false, status: 413, error: type.kind === 'image' ? 'Photos must be under 8 MB.' : 'Music must be under 12 MB.' };
	}

	// Per-invitation storage cap: the file is recorded (atomically, within the quota) before it is stored.
	const key = newMediaKey(invitationId, type.ext);
	let reserved = await reserveMedia(d1, bucket, invitationId, key, bytes.byteLength);
	if (!reserved) {
		// Full: reclaim files uploaded over a week ago that this invitation no longer uses, then
		// try once more. Read the draft and published version again now.
		const current = await getOwnedInvitation(db, invitationId, ownerId);
		if (!current) return { ok: false, status: 404, error: 'Invitation not found' };
		await reclaimUnusedMedia(bucket, d1, invitationId, referencedMedia(current.content, current.publishedContent));
		// Retry even if this request freed nothing: a concurrent request may have.
		reserved = await reserveMedia(d1, bucket, invitationId, key, bytes.byteLength);
	}
	if (!reserved) return { ok: false, status: 413, error: 'This invitation has reached its storage limit for photos and music.' };

	try {
		await bucket.put(key, bytes, {
			httpMetadata: { contentType: type.contentType, cacheControl: 'public, max-age=31536000, immutable' },
			customMetadata: { owner: ownerId, invitation: invitationId }
		});
	} catch (err) {
		await releaseMedia(d1, key);
		throw err;
	}

	// The invitation may have been deleted while this file was being stored; its cleanup has
	// already run, so remove the file and its row now.
	if (!(await getOwnedInvitation(db, invitationId, ownerId))) {
		await bucket.delete(key).catch((e) => console.error('orphan cleanup failed', key, e));
		await releaseMedia(d1, key);
		return { ok: false, status: 404, error: 'Invitation not found' };
	}
	return { ok: true, src: mediaPath(key), kind: type.kind, bytes: bytes.byteLength };
}
