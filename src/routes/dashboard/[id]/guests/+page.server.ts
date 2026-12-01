import { error, fail } from '@sveltejs/kit';
import type { Region } from '#lib/invitation/schema.ts';
import {
	addGuests,
	editGuest,
	listGuests,
	MAX_GUEST_PASTE_LENGTH,
	MAX_GUESTS,
	parseGuestPaste,
	removeGuest,
	validateGuest,
	type GuestFields
} from '#lib/server/guests.ts';
import { requireHost } from '#lib/server/guard.ts';
import { getOwnedInvitation } from '#lib/server/invitations.ts';
import { displayPhone } from '#lib/server/rsvps.ts';
import type { Actions, PageServerLoad, RequestEvent } from './$types';

const PAGE_SIZE = 40;

async function requireGuestList(event: RequestEvent) {
	const host = await requireHost(event);
	const invitation = await getOwnedInvitation(host.db, event.params.id, host.id);
	if (!invitation) error(404, 'Not found');
	const region = (invitation.publishedContent ?? invitation.content).region === 'US' ? 'US' : 'IN';
	return { host, invitation, region } as const;
}

export const load: PageServerLoad = async (event) => {
	const { host, invitation, region } = await requireGuestList(event);
	event.setHeaders({ 'cache-control': 'private, no-store' });
	const rows = await listGuests(host.db, invitation.id, host.id);
	const filter = event.url.searchParams.get('filter');
	const status = filter === 'replied' || filter === 'not-replied' ? filter : 'all';
	const replied = rows.filter((row) => row.replied).length;
	const matching = status === 'all' ? rows : rows.filter((row) => row.replied === (status === 'replied'));
	const pages = Math.max(1, Math.ceil(matching.length / PAGE_SIZE));
	const requestedPage = Number(event.url.searchParams.get('page') ?? 1);
	const page = Number.isSafeInteger(requestedPage) ? Math.max(1, Math.min(pages, requestedPage)) : 1;
	const entries = matching.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map(({ guest, replied }) => ({
		id: guest.id,
		name: guest.name,
		email: guest.email,
		phone: guest.phone && displayPhone(guest.phone),
		partySize: guest.partySize,
		group: guest.group,
		replied
	}));
	return {
		invitation: { id: invitation.id, title: invitation.title, region },
		counts: { all: rows.length, replied, 'not-replied': rows.length - replied },
		status,
		page,
		pages,
		entries
	};
};

function getText(form: FormData, field: string) {
	const value = form.get(field);
	return typeof value === 'string' ? value : '';
}

function submittedRegion(form: FormData, fallback: Region): Region {
	const value = form.get('region');
	return value === 'IN' || value === 'US' ? value : fallback;
}

function guestFields(form: FormData): GuestFields {
	return {
		name: getText(form, 'name'),
		email: getText(form, 'email'),
		phone: getText(form, 'phone'),
		partySize: getText(form, 'partySize'),
		group: getText(form, 'group')
	};
}

const guestLimit = MAX_GUESTS.toLocaleString('en-US');
const fullMessage = `The guest list can hold up to ${guestLimit} entries. Remove some guests or import a smaller batch.`;

export const actions = {
	add: async (event) => {
		const { host, invitation, region } = await requireGuestList(event);
		const form = await event.request.formData();
		const values = guestFields(form);
		const inputRegion = submittedRegion(form, region);
		const result = validateGuest(values, region, inputRegion);
		if ('error' in result) return fail(400, { action: 'add' as const, error: result.error, values, inputRegion });
		const added = await addGuests(host.db, invitation.id, host.id, [result.guest]);
		if (!added) return fail(409, { action: 'add' as const, error: fullMessage, values, inputRegion });
		return { action: 'add' as const, message: 'Guest added.' };
	},
	import: async (event) => {
		const { host, invitation, region } = await requireGuestList(event);
		const form = await event.request.formData();
		const paste = getText(form, 'paste');
		const inputRegion = submittedRegion(form, region);
		if (paste.length > MAX_GUEST_PASTE_LENGTH) {
			return fail(400, { action: 'import' as const, error: 'Paste fewer lines at a time.' });
		}
		const { entries, issues, rejected, retryPaste } = parseGuestPaste(paste, region, inputRegion);
		if (!entries.length) {
			return fail(400, { action: 'import' as const, error: 'No guest entries could be imported.', paste, issues, rejected, inputRegion });
		}
		if (entries.length > MAX_GUESTS) {
			return fail(400, { action: 'import' as const, error: `Paste up to ${guestLimit} guests at a time.`, paste, issues, rejected, inputRegion });
		}
		const added = await addGuests(host.db, invitation.id, host.id, entries);
		if (!added) return fail(409, { action: 'import' as const, error: fullMessage, paste, issues, rejected, inputRegion });
		return { action: 'import' as const, message: `Added ${added} ${added === 1 ? 'guest' : 'guests'}.`, paste: retryPaste, issues, rejected, inputRegion: rejected ? inputRegion : region };
	},
	edit: async (event) => {
		const { host, invitation, region } = await requireGuestList(event);
		const form = await event.request.formData();
		const id = getText(form, 'id');
		const values = guestFields(form);
		const inputRegion = submittedRegion(form, region);
		const result = validateGuest(values, region, inputRegion);
		if ('error' in result) return fail(400, { action: 'edit' as const, id, error: result.error, values, inputRegion });
		if (!(await editGuest(host.db, invitation.id, host.id, id, result.guest))) error(404, 'Not found');
		return { action: 'edit' as const, message: 'Guest updated.' };
	},
	remove: async (event) => {
		const { host, invitation } = await requireGuestList(event);
		const id = getText(await event.request.formData(), 'id');
		if (!(await removeGuest(host.db, invitation.id, host.id, id))) error(404, 'Not found');
		return { action: 'remove' as const, message: 'Guest removed.' };
	}
} satisfies Actions;
