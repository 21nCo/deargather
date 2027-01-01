import { and, desc, eq, sql } from 'drizzle-orm';
import {
	DEFAULT_TIME_ZONE,
	designSchema,
	invitationContentSchema,
	isCoupleOccasion,
	timeZoneSchema,
	type Design,
	type InvitationContent,
	type InvitationEvent,
	type Occasion,
	type Region
} from '../invitation/schema.ts';
import type { Db } from './db/client.ts';
import { OCCASION_LABELS, tx } from '../invitation/i18n.ts';
import { invitations, type InvitationRow } from './db/app-schema.ts';
import { findSeedInvitation, legacySampleSlug } from './seed.ts';
import { hasValidSlugFormat, isValidSlug, RESERVED_SLUGS } from './slugs.ts';

export interface StarterInput {
	partner1: string;
	partner2: string;
	/** YYYY-MM-DD of the main event. */
	date: string;
	occasion?: Occasion;
	region?: Region;
	timezone?: string;
}

const STARTER_WELCOME = {
	wedding: "We can't wait to celebrate with you.",
	engagement: "We'd love for you to join us.",
	birthday: 'Come celebrate with us.',
	'baby-shower': "We'd love for you to join us.",
	'bridal-shower': "We'd love for you to join us.",
	graduation: 'Help us celebrate this milestone.',
	celebration: 'Come celebrate with us.'
} satisfies Record<Occasion, string>;

const STARTER_EVENT_KIND = {
	wedding: 'wedding',
	engagement: 'engagement',
	birthday: 'birthday',
	'baby-shower': 'shower',
	'bridal-shower': 'shower',
	graduation: 'graduation',
	celebration: 'party'
} satisfies Record<Occasion, InvitationEvent['kind']>;

/** A complete, valid first draft from the few things the host types on the dashboard. */
export function starterContent({ partner1, partner2, date, occasion = 'wedding', region = 'IN', timezone }: StarterInput): InvitationContent {
	const us = region === 'US';
	return invitationContentSchema.parse({
		occasion,
		region,
		timezone: timeZoneSchema.catch(DEFAULT_TIME_ZONE).parse(timezone),
		hosts: { partner1: { name: partner1 }, partner2: partner2 ? { name: partner2 } : undefined },
		welcome: STARTER_WELCOME[occasion],
		families: isCoupleOccasion(occasion) ? { invitedBy: 'Together with their families' } : undefined,
		events: [{
			id: occasion,
			kind: STARTER_EVENT_KIND[occasion],
			name: occasion === 'celebration' ? 'Celebration' : OCCASION_LABELS[occasion],
			main: true,
			date,
			start: us ? '17:00' : '10:00'
		}],
		// Written out, not left to the schema default: stored invitations without meal choices read that one.
		rsvp: { mealOptions: us ? ['Chicken', 'Fish', 'Vegetarian'] : ['Vegetarian', 'Non-vegetarian', 'Vegan'] },
		closing: { signoff: partner2 ? `${partner1} & ${partner2}` : partner1 }
	});
}

export const DEFAULT_DESIGN: Design = designSchema.parse({ template: 'cinematic', animations: 'full' });

/** ASCII slug from free text; empty when nothing usable remains (e.g. names only in Telugu). */
export function slugify(text: string, max = 24): string {
	return text
		.normalize('NFKD')
		.replace(/[̀-ͯ]/g, '')
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '')
		.slice(0, max)
		.replace(/-+$/g, '');
}

/** Longest base slug; leaves room for "-invite" or a "-xxxxxx" suffix within the 64-char limit. */
const MAX_BASE = 56;

export function baseSlug({ partner1, partner2, occasion = 'wedding' }: Pick<StarterInput, 'partner1' | 'partner2' | 'occasion'>): string {
	const a = slugify(partner1);
	const b = slugify(partner2);
	if (!isCoupleOccasion(occasion)) {
		const name = [a, b].find((value) => /[a-z]/.test(value)) ?? 'invitation';
		return `${name}-${occasion}`;
	}
	const joined = a && b ? `${a}-weds-${b}` : a || b || 'invitation';
	return joined.slice(0, MAX_BASE).replace(/-+$/g, '');
}

const randomSuffix = () => crypto.randomUUID().slice(0, 6);

async function slugTaken(db: Db, slug: string): Promise<boolean> {
	if (findSeedInvitation(slug) || legacySampleSlug(slug)) return true;
	const row = await db.select({ id: invitations.id }).from(invitations).where(eq(invitations.slug, slug)).get();
	return !!row;
}

/** First free slug among base, base-2 … base-9, then base-<random>. */
export async function freeSlug(db: Db, base: string): Promise<string> {
	const root = isValidSlug(base) ? base : `${base}-invite`.replace(/^-/, '');
	for (const candidate of [root, ...Array.from({ length: 8 }, (_, i) => `${root}-${i + 2}`)]) {
		if (isValidSlug(candidate) && !(await slugTaken(db, candidate))) return candidate;
	}
	return randomSlug(root);
}

/** `root-xxxxxx`, always a valid slug (falls back to `invitation-xxxxxx`). */
export function randomSlug(root: string): string {
	const candidate = `${root}-${randomSuffix()}`;
	return isValidSlug(candidate) ? candidate : `invitation-${randomSuffix()}`;
}

/** Drizzle wraps driver errors (DrizzleQueryError), so look through the `cause` chain. */
export function isUniqueViolation(e: unknown): boolean {
	for (let x: unknown = e, depth = 0; x && depth < 5; x = (x as { cause?: unknown }).cause, depth++) {
		if (/UNIQUE constraint failed/i.test(String((x as Error).message ?? x))) return true;
	}
	return false;
}

export async function createInvitation(db: Db, ownerId: string, input: StarterInput): Promise<InvitationRow> {
	const content = starterContent(input);
	const title = input.partner2 ? `${input.partner1} & ${input.partner2}` : input.partner1;
	const now = new Date();
	let slug = await freeSlug(db, baseSlug(input));
	for (let attempt = 0; attempt < 3; attempt++) {
		try {
			return await db
				.insert(invitations)
				.values({
					id: crypto.randomUUID(),
					ownerId,
					slug,
					title,
					design: DEFAULT_DESIGN,
					content,
					createdAt: now,
					updatedAt: now
				})
				.returning()
				.get();
		} catch (e) {
			// Another request took the slug between the check and the insert.
			if (!isUniqueViolation(e)) throw e;
			slug = randomSlug(baseSlug(input));
		}
	}
	throw new Error('Could not reserve a link for this invitation');
}

export function listInvitations(db: Db, ownerId: string): Promise<InvitationRow[]> {
	return db
		.select()
		.from(invitations)
		.where(eq(invitations.ownerId, ownerId))
		.orderBy(desc(invitations.updatedAt))
		.all();
}

/** Owner-scoped lookup: returns undefined for other people's invitations. */
export function getOwnedInvitation(db: Db, id: string, ownerId: string): Promise<InvitationRow | undefined> {
	return db
		.select()
		.from(invitations)
		.where(and(eq(invitations.id, id), eq(invitations.ownerId, ownerId)))
		.get();
}

export interface PublishedInvitation {
	/** Absent for the built-in sample invitations. */
	id?: string;
	slug: string;
	title: string;
	design: Design;
	content: InvitationContent;
}

export async function getPublishedBySlug(db: Db, slug: string): Promise<PublishedInvitation | undefined> {
	const row = await db.select().from(invitations).where(eq(invitations.slug, slug)).get();
	if (!row?.publishedContent || !row.publishedDesign) return undefined;
	// Re-validate stored JSON so a bad row can't break the public page.
	const content = invitationContentSchema.safeParse(row.publishedContent);
	const design = designSchema.safeParse(row.publishedDesign);
	if (!content.success || !design.success) return undefined;
	// The public title comes from the published content, not the (draft) dashboard title.
	return { id: row.id, slug: row.slug, title: publicTitle(content.data), design: design.data, content: content.data };
}

/** Robots directive for invitation pages and assets excluded from search. */
export const NOINDEX = 'noindex';

/** What the public invitation routes serve at a slug: a published invitation, else a built-in sample. */
export async function findPublicInvitation(
	db: Db | undefined,
	slug: string
): Promise<(PublishedInvitation & { sample: boolean; noindex: boolean }) | undefined> {
	const published = db ? await getPublishedBySlug(db, slug) : undefined;
	if (published) return { ...published, sample: false, noindex: true };
	const seed = findSeedInvitation(slug);
	return seed ? { ...seed, sample: true, noindex: seed.noindex ?? false } : undefined;
}

/** "Meera & Karthik": the current published names in the invitation's default language. */
export function publicTitle(c: InvitationContent): string {
	const def = c.languages.default;
	const names = [tx(c.hosts.partner1.name, def), c.hosts.partner2 ? tx(c.hosts.partner2.name, def) : ''].filter(Boolean);
	return names.join(' & ') || 'Invitation';
}

/** Byte budget for a saved draft's title, content and design, shared by the editor and agents. */
export const MAX_DRAFT_BYTES = 256 * 1024;

export function draftBytes(input: { title: string; content: InvitationContent; design: Design }): number {
	// The fixed region field uses its own allowance so legacy drafts keep their full byte budget.
	const { region: _region, ...content } = input.content;
	return new TextEncoder().encode(JSON.stringify({ ...input, content })).byteLength;
}

/**
 * Publish the current draft. One statement copies the draft columns as they are at that moment,
 * together with their version, so an autosave landing at the same time can't be half-published
 * or hidden. Drafts are validated on every save, and the public page re-validates what it serves.
 * With `expectedVersion` (the draft version the host reviewed), it publishes only if the draft is
 * still that version, so edits made meanwhile (e.g. by an agent) never go live unseen.
 */
export async function publishInvitation(db: Db, id: string, ownerId: string, expectedVersion?: Date): Promise<boolean> {
	const result = await db
		.update(invitations)
		.set({
			publishedContent: sql`${invitations.content}`,
			publishedDesign: sql`${invitations.design}`,
			publishedVersion: sql`${invitations.updatedAt}`,
			publishedAt: new Date()
		})
		.where(
			and(
				eq(invitations.id, id),
				eq(invitations.ownerId, ownerId),
				expectedVersion ? eq(invitations.updatedAt, expectedVersion) : undefined
			)
		)
		.returning({ id: invitations.id });
	return result.length > 0;
}

/** True when the draft has changed since the version guests see. */
export function hasUnpublishedChanges(row: Pick<InvitationRow, 'updatedAt' | 'publishedVersion' | 'publishedAt'>): boolean {
	return !!row.publishedAt && (!row.publishedVersion || row.updatedAt.getTime() > row.publishedVersion.getTime());
}

export async function unpublishInvitation(db: Db, id: string, ownerId: string): Promise<boolean> {
	const result = await db
		.update(invitations)
		.set({ publishedContent: null, publishedDesign: null, publishedAt: null, publishedVersion: null })
		.where(and(eq(invitations.id, id), eq(invitations.ownerId, ownerId)))
		.returning({ id: invitations.id });
	return result.length > 0;
}

export type SlugChange = 'ok' | 'unchanged' | 'invalid' | 'reserved' | 'taken' | 'not_found';

/**
 * Give an invitation a new link. The old link stops working at once (it is not redirected),
 * and becomes free for anyone to take.
 */
export async function changeSlug(db: Db, id: string, ownerId: string, slug: string): Promise<SlugChange> {
	const row = await getOwnedInvitation(db, id, ownerId);
	if (!row) return 'not_found';
	if (row.slug === slug) return 'unchanged';
	if (RESERVED_SLUGS.has(slug)) return 'reserved';
	if (!hasValidSlugFormat(slug)) return 'invalid';
	if (await slugTaken(db, slug)) return 'taken';
	try {
		const result = await db
			.update(invitations)
			.set({ slug })
			.where(and(eq(invitations.id, id), eq(invitations.ownerId, ownerId)))
			.returning({ id: invitations.id });
		return result.length ? 'ok' : 'not_found';
	} catch (e) {
		// Someone took it between the check and the update.
		if (isUniqueViolation(e)) return 'taken';
		throw e;
	}
}

export async function deleteInvitation(db: Db, id: string, ownerId: string): Promise<boolean> {
	const result = await db
		.delete(invitations)
		.where(and(eq(invitations.id, id), eq(invitations.ownerId, ownerId)))
		.returning({ id: invitations.id });
	return result.length > 0;
}

export type SaveResult =
	| { ok: true; updatedAt: Date }
	| { ok: false; reason: 'not_found' }
	| { ok: false; reason: 'conflict'; updatedAt: Date; lastSaveId: string | null };

/**
 * Save the working draft if nobody else saved since `baseUpdatedAt` (optimistic concurrency):
 * a second tab or device gets a conflict instead of silently overwriting newer edits.
 */
export async function saveDraft(
	db: Db,
	id: string,
	ownerId: string,
	input: { title: string; content: InvitationContent; design: Design; saveId: string },
	baseUpdatedAt: Date
): Promise<SaveResult> {
	let now = new Date();
	// Keep versions strictly increasing even if two saves land in the same millisecond.
	if (now.getTime() <= baseUpdatedAt.getTime()) now = new Date(baseUpdatedAt.getTime() + 1);
	const saved = await db
		.update(invitations)
		.set({ title: input.title, content: input.content, design: input.design, lastSaveId: input.saveId, updatedAt: now })
		.where(and(eq(invitations.id, id), eq(invitations.ownerId, ownerId), eq(invitations.updatedAt, baseUpdatedAt)))
		.returning({ updatedAt: invitations.updatedAt });
	if (saved.length) return { ok: true, updatedAt: saved[0].updatedAt };
	const current = await getOwnedInvitation(db, id, ownerId);
	if (!current) return { ok: false, reason: 'not_found' };
	return { ok: false, reason: 'conflict', updatedAt: current.updatedAt, lastSaveId: current.lastSaveId ?? null };
}
