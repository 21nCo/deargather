import { error, fail } from '@sveltejs/kit';
import { requireHost } from '#lib/server/guard.ts';
import { getOwnedInvitation } from '#lib/server/invitations.ts';
import { deleteRsvp, displayPhone, listRsvps, partyAt, summarize } from '#lib/server/rsvps.ts';
import { invitationContentSchema } from '#lib/invitation/schema.ts';
import { tx } from '#lib/invitation/i18n.ts';
import { sortedEvents } from '#lib/invitation/time.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	const host = await requireHost(event);
	const row = await getOwnedInvitation(host.db, event.params.id, host.id);
	if (!row) error(404, 'Invitation not found');
	// Count against the functions guests answered: the published version when there is one.
	const parsed = invitationContentSchema.safeParse(row.publishedContent ?? row.content);
	const content = parsed.success ? parsed.data : row.content;
	const rows = await listRsvps(host.db, row.id, host.id);
	const def = content.languages.default;
	return {
		invitation: { id: row.id, title: row.title, region: parsed.success ? parsed.data.region : 'IN', live: !!row.publishedAt, rsvpEnabled: content.rsvp.enabled },
		summary: summarize(content, rows),
		events: sortedEvents(content).map((e) => ({ id: e.id, name: tx(e.name, def) })),
		replies: rows.map((r) => ({
			id: r.id,
			name: r.name,
			phone: r.phone,
			phoneDisplay: displayPhone(r.phone),
			// One count per current function (own properties only), so the page never reads inherited keys.
			counts: sortedEvents(content).map((e) => partyAt(r.events, e.id)),
			meal: r.meal,
			message: r.message,
			updatedAt: r.updatedAt.toISOString()
		}))
	};
};

export const actions: Actions = {
	delete: async (event) => {
		const host = await requireHost(event);
		const form = await event.request.formData();
		const id = String(form.get('id') ?? '');
		if (!id || !(await deleteRsvp(host.db, event.params.id, id, host.id))) return fail(404, { error: 'That reply was already removed.' });
		return { deleted: true };
	}
};
