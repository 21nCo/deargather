import { and, asc, eq, exists, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Region } from '../invitation/schema.ts';
import { guests, invitations, rsvps } from './db/app-schema.ts';
import type { Db } from './db/client.ts';
import { normalizePhone } from './rsvps.ts';

export const MAX_GUESTS = 3000;
export const MAX_GUEST_PASTE_LENGTH = MAX_GUESTS * 500;

const singleLine = (max: number) => z.string().trim().max(max).regex(/^[^\u0000-\u001f\u007f]*$/);
const emailSchema = z.email().max(254);
const nameSchema = singleLine(100).min(1);
const groupSchema = singleLine(80);

export interface GuestFields {
	name: string;
	email: string;
	phone: string;
	partySize: string;
	group: string;
}

type GuestInput = Pick<typeof guests.$inferSelect, 'name' | 'email' | 'phone' | 'partySize' | 'group'>;

export function validateGuest(fields: GuestFields, region: Region, inputRegion = region): { guest: GuestInput } | { error: string } {
	const name = nameSchema.safeParse(fields.name);
	if (!name.success) return { error: 'Enter a guest name of up to 100 characters.' };
	const email = fields.email.trim();
	if (email && !emailSchema.safeParse(email).success) return { error: 'Enter a valid email address.' };
	const rawPhone = fields.phone.trim();
	const phone = rawPhone ? normalizePhone(rawPhone, region) : undefined;
	if (rawPhone && inputRegion !== region && phone !== normalizePhone(rawPhone, inputRegion)) {
		return { error: 'The invitation’s region changed. Enter the phone with its country code.' };
	}
	if (rawPhone && !phone) return { error: 'Enter a valid phone number, with a country code if needed.' };
	const partySize = Number(fields.partySize);
	if (!Number.isInteger(partySize) || partySize < 1 || partySize > 21) {
		return { error: 'Enter a party size from 1 to 21.' };
	}
	const group = groupSchema.safeParse(fields.group);
	if (!group.success) return { error: 'Enter a group of up to 80 characters.' };
	return { guest: { name: name.data, email: email || null, phone: phone ?? null, partySize, group: group.data || null } };
}

// A name can be quoted (double quotes escape a quote). Following fields share its first separator.
const guestLine = /^(?:"((?:[^"]|"")*)" *|([^",\t]+))(?:(,|\t)(.*))?$/;

export function parseGuestPaste(paste: string, region: Region, inputRegion = region) {
	const entries: GuestInput[] = [];
	const issues: { line: number; reason: string }[] = [];
	const rejectedLines: string[] = [];
	const lines = paste.split(/\r\n|\r|\n/);

	for (const [index, line] of lines.entries()) {
		if (!line.trim()) continue;
		const match = guestLine.exec(line.replace(/^ +/, ''));
		const tail = match?.[4]?.split(match[3]);
		let result: ReturnType<typeof validateGuest>;
		if (!match || (tail && (tail.length > 2 || tail.some((field) => /[",\t]/.test(field))))) {
			result = { error: 'Use name, email, and phone in order, separated by commas or tabs.' };
		} else {
			result = validateGuest({
				name: match[1]?.replaceAll('""', '"') ?? match[2],
				email: tail?.[0] ?? '',
				phone: tail?.[1] ?? '',
				partySize: '1',
				group: ''
			}, region, inputRegion);
		}
		if ('guest' in result) {
			entries.push(result.guest);
		} else {
			rejectedLines.push(line);
			if (issues.length < 15) issues.push({ line: index + 1, reason: result.error });
		}
	}

	return { entries, issues, rejected: rejectedLines.length, retryPaste: rejectedLines.join('\n') };
}

function ownedInvitation(invitationId: string, ownerId: string) {
	return and(eq(invitations.id, invitationId), eq(invitations.ownerId, ownerId));
}

export async function listGuests(db: Db, invitationId: string, ownerId: string) {
	return db.select({ guest: guests, replied: sql`${rsvps.id} IS NOT NULL`.mapWith(Boolean) })
		.from(guests)
		.innerJoin(invitations, eq(invitations.id, guests.invitationId))
		.leftJoin(rsvps, and(eq(rsvps.invitationId, guests.invitationId), eq(rsvps.phone, guests.phone)))
		.where(ownedInvitation(invitationId, ownerId))
		.orderBy(sql`${guests.name} COLLATE NOCASE`, asc(guests.id))
		.all();
}

/** One atomic insert checks the capacity for the whole batch. A JSON parameter keeps bulk imports
 * under D1's bound-parameter limit. The import format only supplies name, email and phone. */
export async function addGuests(db: Db, invitationId: string, ownerId: string, entries: GuestInput[]) {
	if (entries.length === 0 || entries.length > MAX_GUESTS) return 0;
	const payload = JSON.stringify(entries.map(({ name, email, phone, partySize, group }) =>
		[crypto.randomUUID(), name, email, phone, partySize, group]
	));
	const result = await db.insert(guests).select(sql`
		SELECT json_extract(value, '$[0]'), ${invitationId},
			json_extract(value, '$[1]'), json_extract(value, '$[2]'),
			json_extract(value, '$[3]'), json_extract(value, '$[4]'), json_extract(value, '$[5]')
		FROM json_each(${payload})
		WHERE (SELECT count(*) FROM ${guests} WHERE ${eq(guests.invitationId, invitationId)}) + ${entries.length} <= ${MAX_GUESTS}
			AND EXISTS (SELECT 1 FROM ${invitations} WHERE ${ownedInvitation(invitationId, ownerId)})
	`).run();
	return result.meta.changes;
}

function ownedGuest(db: Db, invitationId: string, ownerId: string, id: string) {
	return and(
		eq(guests.id, id),
		eq(guests.invitationId, invitationId),
		exists(db.select({ id: invitations.id }).from(invitations).where(ownedInvitation(invitationId, ownerId)))
	);
}

export async function editGuest(db: Db, invitationId: string, ownerId: string, id: string, input: GuestInput) {
	const result = await db.update(guests).set(input).where(ownedGuest(db, invitationId, ownerId, id)).run();
	return result.meta.changes > 0;
}

export async function removeGuest(db: Db, invitationId: string, ownerId: string, id: string) {
	const result = await db.delete(guests).where(ownedGuest(db, invitationId, ownerId, id)).run();
	return result.meta.changes > 0;
}
