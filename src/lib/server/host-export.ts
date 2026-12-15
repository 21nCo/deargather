import { error } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import { invitations, type InvitationRow, type RsvpRow } from './db/app-schema.ts';
import { users } from './db/generated/authfn-schema.ts';
import type { Host } from './guard.ts';
import { contentTypeFor, isMediaKey, mediaPath } from './media.ts';
import { listRsvps } from './rsvps.ts';

function attachment(filename: string) {
	return {
		'content-disposition': `attachment; filename="${filename}"`,
		'cache-control': 'private, no-store',
		'x-content-type-options': 'nosniff'
	};
}

function exportUrl(origin: string, id: string, params?: Record<string, string>): string {
	const link = new URL(`/dashboard/${encodeURIComponent(id)}/rsvps.csv`, origin);
	if (params) link.search = new URLSearchParams(params).toString();
	return link.href;
}

export async function accountExport({ db, id }: Host, origin: string): Promise<Response> {
	const account = await exportedAccount(db, id);
	if (!account) error(404, 'Not found');

	const owned = await db.select({ id: invitations.id, title: invitations.title })
		.from(invitations).where(eq(invitations.ownerId, id)).orderBy(invitations.id).all();
	return Response.json({
		version: 1,
		account,
		invitations: owned.map((invitation) => ({
			...invitation,
			data: exportUrl(origin, invitation.id, { export: 'invitation' })
		}))
	}, { headers: attachment('deargather-account.json') });
}

/** The account fields every export includes (the live download and the closure copy). */
export function exportedAccount(db: Host['db'], id: string) {
	return db.select({
		id: users.id,
		email: users.primaryEmail,
		emailVerifiedAt: users.emailVerifiedAt,
		createdAt: users.createdAt,
		updatedAt: users.updatedAt
	}).from(users).where(eq(users.id, id)).get();
}

/** An invitation's settings and full RSVP data, as both exports write them. */
export function invitationRecord(row: InvitationRow, replies: RsvpRow[]) {
	const { id, slug, title, content, design, publishedContent, publishedDesign, publishedAt, createdAt, updatedAt } = row;
	return {
		version: 1,
		invitation: { id, slug, title, content, design, publishedContent, publishedDesign, publishedAt, createdAt, updatedAt },
		rsvps: replies.map(({ id, name, phone, events, meal, message, createdAt, updatedAt }) => ({
			id, name, phone, events, meal, message, createdAt, updatedAt
		}))
	};
}

async function invitationExport(host: Host, row: InvitationRow, origin: string) {
	const replies = await listRsvps(host.db, row.id, host.id);
	return Response.json({
		...invitationRecord(row, replies),
		rsvpCsv: exportUrl(origin, row.id),
		media: exportUrl(origin, row.id, { export: 'media-index' })
	}, { headers: attachment('deargather-invitation.json') });
}

function inInvitation(key: string, invitationId: string): boolean {
	return isMediaKey(key) && key.startsWith(`inv/${invitationId}/`);
}

/** Older uploads can lack metadata. Their immutable key still identifies the owning invitation. */
export function matchesOwner(object: R2Object, ownerId: string, invitationId: string): boolean {
	const { owner, invitation } = object.customMetadata ?? {};
	return inInvitation(object.key, invitationId) &&
		(owner === undefined || owner === ownerId) && (invitation === undefined || invitation === invitationId);
}

/** Serve one export resource after the route has resolved the invitation using getOwnedInvitation. */
export async function hostExport(host: Host, row: InvitationRow, url: URL, format: string, bucket?: R2Bucket): Promise<Response> {
	if (format === 'invitation') return invitationExport(host, row, url.origin);
	if (format !== 'media-index' && format !== 'media') error(404, 'Not found');
	if (!bucket) error(503, 'Storage is unavailable');

	if (format === 'media-index') {
		const prefix = `inv/${row.id}/`;
		const startAfter = url.searchParams.get('after') ?? undefined;
		if (startAfter !== undefined && (!startAfter.startsWith(prefix) || new TextEncoder().encode(startAfter).length > 1024)) {
			error(400, 'Invalid media page. Start from the first page.');
		}
		const page = await bucket.list({ prefix, startAfter, include: ['customMetadata'] });
		const files = page.objects.filter((object) => matchesOwner(object, host.id, row.id)).map((object) => ({
			path: mediaPath(object.key),
			bytes: object.size,
			download: exportUrl(url.origin, row.id, { export: 'media', key: object.key })
		}));
		const lastKey = page.objects.at(-1)?.key;
		const next = page.truncated && lastKey
			? exportUrl(url.origin, row.id, { export: 'media-index', after: lastKey })
			: null;
		return Response.json({ version: 1, files, next }, { headers: attachment('deargather-media.json') });
	}

	const key = url.searchParams.get('key') ?? '';
	if (!inInvitation(key, row.id)) error(404, 'Not found');
	const object = await bucket.get(key);
	if (!object) error(404, 'Not found');
	if (object.key !== key || !matchesOwner(object, host.id, row.id)) {
		await object.body.cancel();
		error(404, 'Not found');
	}
	return new Response(object.body, { headers: {
		...attachment(key.slice(key.lastIndexOf('/') + 1)),
		'content-type': contentTypeFor(key),
		'content-length': String(object.size)
	} });
}
