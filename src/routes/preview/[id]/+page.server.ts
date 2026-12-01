import { error } from '@sveltejs/kit';
import { requireHost } from '#lib/server/guard.ts';
import { getOwnedInvitation } from '#lib/server/invitations.ts';
import { designSchema, invitationContentSchema, type Lang } from '#lib/invitation/schema.ts';
import type { PageServerLoad } from './$types';

/** Owner-only render of the working draft. */
export const load: PageServerLoad = async (event) => {
	const host = await requireHost(event);
	const row = await getOwnedInvitation(host.db, event.params.id, host.id);
	if (!row) error(404, 'Invitation not found');
	const content = invitationContentSchema.safeParse(row.content);
	const design = designSchema.safeParse(row.design);
	if (!content.success || !design.success) error(500, 'This draft has invalid content');
	const requested = event.url.searchParams.get('lang') as Lang | null;
	const lang =
		requested && content.data.languages.available.includes(requested) ? requested : content.data.languages.default;
	event.setHeaders({ 'cache-control': 'private, no-store' });
	return {
		slug: row.slug,
		title: row.title,
		design: design.data,
		content: content.data,
		lang,
		skipGate: event.url.searchParams.get('gate') === '0',
		embed: event.url.searchParams.get('embed') === '1'
	};
};
