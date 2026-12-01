import { error } from '@sveltejs/kit';
import { requireHost } from '#lib/server/guard.ts';
import { getOwnedInvitation, slugify } from '#lib/server/invitations.ts';
import { listRsvps, rsvpCsv } from '#lib/server/rsvps.ts';
import { invitationContentSchema } from '#lib/invitation/schema.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async (event) => {
	const host = await requireHost(event);
	const row = await getOwnedInvitation(host.db, event.params.id, host.id);
	if (!row) error(404, 'Invitation not found');
	const parsed = invitationContentSchema.safeParse(row.publishedContent ?? row.content);
	const content = parsed.success ? parsed.data : row.content;
	const rows = await listRsvps(host.db, row.id, host.id);
	const name = `${slugify(row.title, 40) || 'invitation'}-rsvps.csv`;
	return new Response(rsvpCsv(content, rows), {
		headers: {
			'content-type': 'text/csv; charset=utf-8',
			'content-disposition': `attachment; filename="${name}"`,
			'cache-control': 'private, no-store',
			'x-content-type-options': 'nosniff'
		}
	});
};
