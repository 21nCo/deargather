import { error } from '@sveltejs/kit';
import { requireHost } from '#lib/server/guard.ts';
import { getOwnedInvitation } from '#lib/server/invitations.ts';
import { designSchema, invitationContentSchema } from '#lib/invitation/schema.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	const host = await requireHost(event);
	const row = await getOwnedInvitation(host.db, event.params.id, host.id);
	if (!row) error(404, 'Invitation not found');
	const content = invitationContentSchema.safeParse(row.content);
	const design = designSchema.safeParse(row.design);
	if (!content.success || !design.success) error(500, 'This draft has invalid content');
	event.setHeaders({ 'cache-control': 'private, no-store' });
	return {
		id: row.id,
		slug: row.slug,
		title: row.title,
		content: content.data,
		design: design.data,
		updatedAt: row.updatedAt.toISOString()
	};
};
