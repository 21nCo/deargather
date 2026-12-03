import { error } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import { invitations, type InvitationRow } from './db/app-schema.ts';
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

function exportPath(id: string, params?: Record<string, string>): string {
	const path = `/dashboard/${encodeURIComponent(id)}/rsvps.csv`;
	return params ? `${path}?${new URLSearchParams(params)}` : path;
}

async function accountExport({ db, id }: Host) {
	const account = await db.select({
		id: users.id,
		email: users.primaryEmail,
		emailVerifiedAt: users.emailVerifiedAt,
		createdAt: users.createdAt,
		updatedAt: users.updatedAt
	}).from(users).where(eq(users.id, id)).get();
	if (!account) error(404, 'Not found');

	const owned = await db.select({ id: invitations.id, title: invitations.title })
		.from(invitations).where(eq(invitations.ownerId, id)).orderBy(invitations.id).all();
	return Response.json({
		version: 1,
		account,
		invitations: owned.map((invitation) => ({
			...invitation,
			data: exportPath(invitation.id, { export: 'invitation' })
		}))
	}, { headers: attachment('deargather-account.json') });
}

async function invitationExport(host: Host, row: InvitationRow) {
	const replies = await listRsvps(host.db, row.id, host.id);
	const { id, slug, title, content, design, publishedContent, publishedDesign, publishedAt, createdAt, updatedAt } = row;
	return Response.json({
		version: 1,
		invitation: { id, slug, title, content, design, publishedContent, publishedDesign, publishedAt, createdAt, updatedAt },
		rsvps: replies.map(({ id, name, phone, events, meal, message, createdAt, updatedAt }) => ({
			id, name, phone, events, meal, message, createdAt, updatedAt
		})),
		rsvpCsv: exportPath(id),
		media: exportPath(id, { export: 'media-index' })
	}, { headers: attachment('deargather-invitation.json') });
}

function inInvitation(key: string, invitationId: string): boolean {
	return isMediaKey(key) && key.startsWith(`inv/${invitationId}/`);
}

/** Older uploads can lack metadata. Their immutable key still identifies the owning invitation. */
function matchesOwner(object: R2Object, ownerId: string, invitationId: string): boolean {
	const { owner, invitation } = object.customMetadata ?? {};
	return inInvitation(object.key, invitationId) &&
		(owner === undefined || owner === ownerId) && (invitation === undefined || invitation === invitationId);
}

/** Serve one export resource after the route has resolved the invitation using getOwnedInvitation. */
export async function hostExport(host: Host, row: InvitationRow, url: URL, format: string, bucket?: R2Bucket): Promise<Response> {
	if (format === 'account') return accountExport(host);
	if (format === 'invitation') return invitationExport(host, row);
	if (format !== 'media-index' && format !== 'media') error(404, 'Not found');
	if (!bucket) error(503, 'Storage is unavailable');

	if (format === 'media-index') {
		const cursor = url.searchParams.get('cursor') ?? undefined;
		const page = await bucket.list({ prefix: `inv/${row.id}/`, cursor, include: ['customMetadata'] });
		const files = page.objects.filter((object) => matchesOwner(object, host.id, row.id)).map((object) => ({
			path: mediaPath(object.key),
			bytes: object.size,
			download: exportPath(row.id, { export: 'media', key: object.key })
		}));
		const next = page.truncated ? exportPath(row.id, { export: 'media-index', cursor: page.cursor }) : null;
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
