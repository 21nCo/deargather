import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { InvitationContent, Region } from '../invitation/schema.ts';
import { tx } from '../invitation/i18n.ts';
import { dateIn, sortedEvents } from '../invitation/time.ts';
import { isUniqueViolation } from './invitations.ts';
import type { Db } from './db/client.ts';
import { invitations, rsvps, type RsvpRow } from './db/app-schema.ts';

const hasPlus = (phone: string) => /^\(?\+/.test(phone);
const isInternational = (phone: string) => hasPlus(phone.trim()) || phone.replace(/\D/g, '').startsWith('00');
const nanpNumber = /^([2-9]\d{2})([2-9]\d{2})(\d{4})$/;

/** Normalize regional local forms and explicit country codes to E.164. */
export function normalizePhone(input: string, region: Region = 'IN'): string | undefined {
	const trimmed = input.trim();
	if (!/^[+\d\s().-]{6,32}$/.test(trimmed)) return undefined;
	let digits = trimmed.replace(/\D/g, '');
	const plus = hasPlus(trimmed);
	if (!plus && digits.startsWith('00')) digits = digits.slice(2);
	else if (!plus && region === 'US') {
		const local = digits.length === 11 && digits.startsWith('1') ? digits.slice(1) : digits;
		if (trimmed.includes('+') || !nanpNumber.test(local)) return undefined;
		digits = `1${local}`;
	}
	else if (!plus && digits.length === 11 && digits.startsWith('0')) digits = `91${digits.slice(1)}`;
	else if (!plus && digits.length === 10) digits = `91${digits}`;
	else if (!plus && digits.length === 12 && /^91[6-9]/.test(digits)) {
		// "91 98765 43210": an Indian number typed with its country code but no +.
	}
	else if (!plus) return undefined;
	if (digits.length < 8 || digits.length > 15 || digits.startsWith('0')) return undefined;
	// Indian mobile numbers are 91 + ten digits starting 6–9.
	if (digits.startsWith('91') && digits.length === 12 && !/^91[6-9]/.test(digits)) return undefined;
	return `+${digits}`;
}

/** Format Indian and NANP phone numbers for hosts. */
export function displayPhone(e164: string): string {
	if (e164.startsWith('+1')) {
		const m = nanpNumber.exec(e164.slice(2));
		return m ? `+1 (${m[1]}) ${m[2]}-${m[3]}` : e164;
	}
	const m = /^\+91(\d{5})(\d{5})$/.exec(e164);
	return m ? `+91 ${m[1]} ${m[2]}` : e164;
}

/** An old reply may use the other country code if the invitation's region changed. */
export function alternateLocalPhone(input: string, e164: string): string | undefined {
	if (isInternational(input)) return undefined;
	const match = /^\+(1|91)([6-9]\d{9})$/.exec(e164);
	if (!match || !nanpNumber.test(match[2])) return undefined;
	const [, code, local] = match;
	// "91 71855 50123" already specifies the country code on an Indian invitation.
	if (code === '91' && input.replace(/\D/g, '') === `91${local}`) return undefined;
	return `+${code === '1' ? '91' : '1'}${local}`;
}

/** Most people one reply can bring to one function (the guest plus their plus-ones). */
export function maxPartySize(c: InvitationContent): number {
	return c.rsvp.allowPlusOnes ? 1 + c.rsvp.maxPlusOnes : 1;
}

/** Replies are accepted while RSVP is on and until the deadline day ends in the invitation's time zone. */
export function rsvpOpen(c: InvitationContent, now = new Date()): boolean {
	if (!c.rsvp.enabled) return false;
	if (!c.rsvp.deadline) return true;
	// Calendar dates compare as strings (YYYY-MM-DD); no midnight conversion, so clock changes can't cut the day short.
	return dateIn(now, c.timezone) <= c.rsvp.deadline;
}

/**
 * People coming to one function in a reply's event map. Own properties only: an event id such as
 * `constructor` must never pick up something inherited from Object.prototype.
 */
export function partyAt(events: Record<string, unknown>, id: string): number {
	const n = Object.hasOwn(events, id) ? events[id] : undefined;
	return typeof n === 'number' && Number.isFinite(n) ? n : 0;
}

export const rsvpBodySchema = z.object({
	name: z.string().trim().min(1).max(100),
	phone: z.string().max(40),
	region: z.enum(['IN', 'US']).optional(),
	events: z.record(z.string().max(64), z.number().int().min(0).max(21)),
	meal: z.string().max(60).optional(),
	message: z.string().trim().max(500).optional(),
	revision: z.string().max(80).nullable().optional(),
	turnstileToken: z.string().max(4096).optional()
});
export type RsvpBody = z.infer<typeof rsvpBodySchema>;

export interface RsvpInput {
	name: string;
	phone: string;
	events: Record<string, number>;
	meal: string | null;
	message: string | null;
}

export type RsvpError = 'name' | 'phone' | 'events' | 'meal' | 'phone_region';

/** Check a reply against the published invitation; every function gets an answer. */
export function validateRsvp(c: InvitationContent, body: RsvpBody): { ok: true; input: RsvpInput } | { ok: false; error: RsvpError } {
	const name = body.name.replace(/\s+/g, ' ').trim();
	if (!name) return { ok: false, error: 'name' };
	// Forms loaded before the region hint was added used the Indian dialing rules.
	if ((body.region ?? 'IN') !== c.region && !isInternational(body.phone)) {
		return { ok: false, error: body.region ? 'phone_region' : 'phone' };
	}
	const phone = normalizePhone(body.phone, c.region);
	if (!phone) return { ok: false, error: 'phone' };
	const max = maxPartySize(c);
	const ids = c.events.map((e) => e.id);
	const keys = Object.keys(body.events);
	if (keys.length !== ids.length || !ids.every((id) => Object.hasOwn(body.events, id))) return { ok: false, error: 'events' };
	const events: Record<string, number> = {};
	for (const id of ids) {
		const n = Object.hasOwn(body.events, id) ? body.events[id] : undefined;
		if (typeof n !== 'number' || !Number.isInteger(n) || n < 0 || n > max) return { ok: false, error: 'events' };
		events[id] = n;
	}
	const coming = Object.values(events).some((n) => n > 0);
	let meal: string | null = null;
	if (body.meal) {
		if (!c.rsvp.mealOptions.includes(body.meal)) return { ok: false, error: 'meal' };
		meal = coming ? body.meal : null;
	}
	return { ok: true, input: { name, phone, events, meal, message: body.message || null } };
}

async function sha256(value: string): Promise<string> {
	const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
	return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** The cookie that lets one device read back its own reply: `<rsvp id>.<secret>`. */
export const rsvpCookieName = (invitationId: string) => `dg_rsvp_${invitationId}`;

/** Upper bound on replies per invitation, so one invitation can't grow the database without limit. */
export const MAX_RSVPS_PER_INVITATION = 3000;

export type SaveRsvpResult =
	| { ok: true; row: RsvpRow; cookie: string }
	/** Another household's reply already uses this phone number. */
	| { ok: false; reason: 'taken' | 'phone_country' | 'changed' }
	| { ok: false; reason: 'full' };

/**
 * Save a reply. A device that already replied (`own`, from its cookie) changes its own row,
 * phone number included. Anyone else adds a new household, unless the number already has a
 * reply ('taken': only the device that sent a reply can replace it) or the invitation is full.
 * Each write is one statement, so simultaneous replies can't pass the cap or both claim a number.
 * An alternate local phone match requires the guest to confirm their country code before adding a reply.
 * Every save issues a new device token.
 */
export async function saveRsvp(
	db: Db,
	invitationId: string,
	input: RsvpInput,
	own?: RsvpRow,
	now = new Date(),
	cap = MAX_RSVPS_PER_INVITATION,
	alternatePhone?: string
): Promise<SaveRsvpResult> {
	const token = crypto.randomUUID().replaceAll('-', '') + crypto.randomUUID().replaceAll('-', '');
	const editTokenHash = await sha256(token);
	const done = (row: RsvpRow): SaveRsvpResult => ({ ok: true, row, cookie: `${row.id}.${token}` });

	if (own) {
		try {
			const updatedAt = new Date(Math.max(now.getTime(), own.updatedAt.getTime() + 1));
			const row = await db
				.update(rsvps)
				.set({ ...input, editTokenHash, updatedAt })
				.where(and(eq(rsvps.id, own.id), eq(rsvps.invitationId, invitationId), eq(rsvps.editTokenHash, own.editTokenHash)))
				.returning()
				.get();
			if (row) return done(row);
			// A concurrent change or removal must not turn this update into a new reply.
			return { ok: false, reason: 'changed' };
		} catch (e) {
			if (isUniqueViolation(e)) return { ok: false, reason: 'taken' };
			throw e;
		}
	}

	const id = crypto.randomUUID();
	const invite = eq(rsvps.invitationId, invitationId);
	const phones = alternatePhone ? [input.phone, alternatePhone] : [input.phone];
	const insert = db.insert(rsvps)
		.select(sql`
			SELECT ${id}, ${invitationId}, ${input.phone}, ${input.name}, ${JSON.stringify(input.events)}, ${input.meal},
				${input.message}, ${editTokenHash}, ${now.getTime()}, ${now.getTime()}
			WHERE (SELECT count(*) FROM ${rsvps} WHERE ${invite}) < ${cap}
			  AND NOT EXISTS (SELECT 1 FROM ${rsvps} WHERE ${invite} AND ${rsvps.phone} = ${alternatePhone ?? null})
		`)
		.onConflictDoNothing({ target: [rsvps.invitationId, rsvps.phone] })
		.returning();
	const matching = db.select({
		phone: rsvps.phone,
		atCap: sql`(SELECT count(*) FROM ${rsvps} WHERE ${invite}) >= ${cap}`.mapWith(Boolean)
	}).from(rsvps).where(and(invite, inArray(rsvps.phone, phones)));
	// D1 runs the batch in one transaction, so a concurrent delete can't change why the insert failed.
	const [[row], matches] = await db.batch([insert, matching]);
	if (row) return done(row);
	if (matches.some(({ phone }) => phone === input.phone)) return { ok: false, reason: 'taken' };
	if (matches[0] && !matches[0].atCap) return { ok: false, reason: 'phone_country' };
	return { ok: false, reason: 'full' };
}

async function deviceReply(invitationId: string, cookie: string | undefined) {
	if (!cookie || cookie.length > 165) return undefined;
	const [id, token, extra] = cookie.split('.');
	if (!id || !token || extra !== undefined || token.length > 128) return undefined;
	return and(eq(rsvps.id, id), eq(rsvps.invitationId, invitationId), eq(rsvps.editTokenHash, await sha256(token)));
}

/** The reply this device sent (its cookie matches), if any. */
export async function ownRsvp(db: Db, invitationId: string, cookie: string | undefined): Promise<RsvpRow | undefined> {
	const match = await deviceReply(invitationId, cookie);
	return match ? db.select().from(rsvps).where(match).get() : undefined;
}

/** Identifies the reply the guest saw without sending the device credential to JavaScript. */
export const rsvpRevision = (row: RsvpRow) => `${row.id}:${row.updatedAt.getTime()}`;

/** Match the device credential and the displayed revision in the deletion statement. */
export async function deleteOwnRsvp(db: Db, invitationId: string, cookie: string | undefined, revision: string): Promise<boolean> {
	const match = await deviceReply(invitationId, cookie);
	if (!match) return false;
	return !!(await db.delete(rsvps)
		.where(and(match, sql`${rsvps.id} || ':' || ${rsvps.updatedAt} = ${revision}`))
		.returning({ id: rsvps.id }).get());
}

/** All replies to one of the host's invitations, newest first (empty for other people's). */
export function listRsvps(db: Db, invitationId: string, ownerId: string): Promise<RsvpRow[]> {
	return db
		.select({ r: rsvps })
		.from(rsvps)
		.innerJoin(invitations, eq(invitations.id, rsvps.invitationId))
		.where(and(eq(rsvps.invitationId, invitationId), eq(invitations.ownerId, ownerId)))
		.orderBy(desc(rsvps.updatedAt))
		.all()
		.then((rows) => rows.map((x) => x.r));
}

/** The answers (not names or phones) to all of a host's invitations, for the dashboard's totals. */
export function listRsvpAnswersForOwner(
	db: Db,
	ownerId: string
): Promise<Pick<RsvpRow, 'invitationId' | 'events' | 'meal'>[]> {
	return db
		.select({ invitationId: rsvps.invitationId, events: rsvps.events, meal: rsvps.meal })
		.from(rsvps)
		.innerJoin(invitations, eq(invitations.id, rsvps.invitationId))
		.where(eq(invitations.ownerId, ownerId))
		.all();
}

export async function deleteRsvp(db: Db, invitationId: string, rsvpId: string, ownerId: string): Promise<boolean> {
	const result = await db
		.delete(rsvps)
		.where(
			and(
				eq(rsvps.id, rsvpId),
				eq(rsvps.invitationId, invitationId),
				sql`exists (select 1 from ${invitations} where ${invitations.id} = ${rsvps.invitationId} and ${invitations.ownerId} = ${ownerId})`
			)
		)
		.returning({ id: rsvps.id });
	return result.length > 0;
}

export interface RsvpSummary {
	replies: number;
	/** Households coming to at least one function. */
	coming: number;
	/** People coming, each household counted once at its largest party across the functions. */
	people: number;
	declined: number;
	events: { id: string; name: string; households: number; people: number }[];
	/** People per meal choice, counted once per household at its largest party. */
	meals: { meal: string; people: number }[];
}

export function summarize(c: InvitationContent, rows: Pick<RsvpRow, 'events' | 'meal'>[]): RsvpSummary {
	const def = c.languages.default;
	const events = sortedEvents(c).map((e) => {
		const going = rows.map((r) => partyAt(r.events, e.id)).filter((n) => n > 0);
		return { id: e.id, name: tx(e.name, def), households: going.length, people: going.reduce((a, b) => a + b, 0) };
	});
	const meals = new Map<string, number>();
	let coming = 0;
	let people = 0;
	const ids = events.map((e) => e.id);
	for (const r of rows) {
		// Only functions still on the invitation count (a removed function's answers are ignored).
		const party = Math.max(0, ...ids.map((id) => partyAt(r.events, id)));
		if (party === 0) continue;
		coming++;
		people += party;
		const key = r.meal ?? 'No preference';
		meals.set(key, (meals.get(key) ?? 0) + party);
	}
	return {
		replies: rows.length,
		coming,
		people,
		declined: rows.length - coming,
		events,
		meals: [...meals].map(([meal, people]) => ({ meal, people })).sort((a, b) => b.people - a.people)
	};
}

/** Spreadsheet formulas in a cell (=, +, -, @) are neutralised so opening the CSV can't run them. */
function csvCell(value: string): string {
	const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
	return /[",\n\r]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

export function rsvpCsv(c: InvitationContent, rows: RsvpRow[]): string {
	const def = c.languages.default;
	const events = sortedEvents(c);
	const header = ['Name', 'Phone', ...events.map((e) => tx(e.name, def)), 'Meal', 'Message', 'Replied at (UTC)'];
	const lines = rows.map((r) => [
		r.name,
		displayPhone(r.phone),
		...events.map((e) => String(partyAt(r.events, e.id))),
		r.meal ?? '',
		r.message ?? '',
		r.updatedAt.toISOString().replace('T', ' ').slice(0, 16)
	]);
	// Keep the leading plus in spreadsheets. Only digits and phone-format punctuation may enter the string literal.
	const phoneCell = (v: string) => (/^\+[\d ()-]+$/.test(v) ? `"=""${v}"""` : csvCell(v));
	const line = (l: string[]) => l.map((v, i) => (i === 1 ? phoneCell(v) : csvCell(v))).join(',');
	// BOM so Excel reads UTF-8 names (Telugu, Hindi) correctly.
	return '\uFEFF' + [header, ...lines].map(line).join('\r\n') + '\r\n';
}

export async function countRsvps(db: Db, invitationId: string): Promise<number> {
	const row = await db
		.select({ n: sql<number>`count(*)` })
		.from(rsvps)
		.where(eq(rsvps.invitationId, invitationId))
		.get();
	return Number(row?.n ?? 0);
}
