import { requireHost } from '#lib/server/guard.ts';
import { listInvitations } from '#lib/server/invitations.ts';
import { EXPORT_DAYS } from '#lib/server/account-closure.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	const host = await requireHost(event);
	event.setHeaders({ 'cache-control': 'private, no-store' });
	const invitations = await listInvitations(host.db, host.id);
	return { email: host.email, invitationCount: invitations.length, exportDays: EXPORT_DAYS };
};
