import { error, json, type RequestHandler } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import { getOwnedInvitation } from '#lib/server/invitations.ts';
import { hit, limitKey } from '#lib/server/limits.ts';
import { MAX_BYTES } from '#lib/server/media.ts';
import { storeMedia } from '#lib/server/upload.ts';

/** Uploads per host per hour (photos are resized in the browser first, so this is generous). */
const UPLOADS_PER_HOUR = 120;

/**
 * Upload one photo or music file for an invitation the host owns.
 * Body: the raw file bytes (not multipart), so size can be checked before reading.
 * Query: ?kind=image|audio, the kind the editor expects; anything else is refused before storage.
 */
export const POST: RequestHandler = async ({ request, params, locals, url }) => {
	const origin = request.headers.get('origin');
	if (origin && origin !== url.origin) error(403, 'Cross-site request');
	if (!locals.db) error(503, 'Storage is unavailable');
	const session = await locals.getSession();
	if (!session || session.type !== 'session') error(401, 'Sign in again');

	const expected = url.searchParams.get('kind');
	if (expected !== 'image' && expected !== 'audio') error(400, 'Say whether this is an image or audio file');

	const row = await getOwnedInvitation(locals.db, params.id!, session.actorId);
	if (!row) error(404, 'Invitation not found');

	const declared = Number(request.headers.get('content-length') ?? NaN);
	if (!Number.isFinite(declared) || declared <= 0) error(411, 'Send the file size');
	if (declared > Math.max(MAX_BYTES.image, MAX_BYTES.audio)) error(413, 'File is too large');

	const limited = await hit(env.DB, await limitKey('upload', session.actorId), UPLOADS_PER_HOUR, 3600);
	if (!limited.allowed) error(429, 'Too many uploads. Try again later.');

	const bytes = new Uint8Array(await request.arrayBuffer());
	const stored = await storeMedia({ db: locals.db, d1: env.DB, bucket: env.MEDIA, invitationId: row.id, ownerId: session.actorId, bytes, expected });
	if (!stored.ok) {
		if (stored.status === 404) error(404, stored.error);
		return json({ ok: false, error: stored.error }, { status: stored.status });
	}
	return json({ ok: true, src: stored.src, kind: stored.kind, bytes: stored.bytes });
};
