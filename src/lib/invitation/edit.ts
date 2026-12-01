import type { InvitationContent, InvitationEvent, Lang, LocalizedText, Venue } from './schema.ts';

/** The text for exactly `lang` (no fallback), for showing in an editor field. */
export function textIn(value: LocalizedText | undefined, lang: Lang, defaultLang: Lang): string {
	if (value == null) return '';
	if (typeof value === 'string') return lang === defaultLang ? value : '';
	return value[lang] ?? '';
}

/**
 * Set the text for one language. The editor always stores per-language objects, so changing
 * the default language never reinterprets existing text. Empty text removes that language;
 * nothing left → undefined (or `{}` for required fields).
 */
export function withText(
	value: LocalizedText | undefined,
	lang: Lang,
	text: string,
	defaultLang: Lang,
	required = false
): LocalizedText | undefined {
	const map: Partial<Record<Lang, string>> =
		value == null ? {} : typeof value === 'string' ? { [defaultLang]: value } : { ...value };
	if (text.trim() === '') delete map[lang];
	else map[lang] = text;
	// Required fields keep an empty object so the draft stays valid while being typed.
	return Object.keys(map).length || required ? map : undefined;
}

type Obj = Record<string, unknown>;
const asObj = (v: unknown): Obj | undefined => (v && typeof v === 'object' ? (v as Obj) : undefined);

/** Every localized field in the content schema, as [container, key] pairs. */
function localizedSlots(c: InvitationContent): [Obj, string][] {
	const slots: [Obj, string][] = [];
	const add = (o: unknown, ...keys: string[]) => {
		const obj = asObj(o);
		if (obj) for (const k of keys) slots.push([obj, k]);
	};
	add(c.hosts.partner1, 'name', 'fullName', 'parents', 'bio');
	add(c.hosts.partner2, 'name', 'fullName', 'parents', 'bio');
	add(c.invocation, 'text');
	add(c, 'gateLine', 'headline', 'welcome');
	add(c.families, 'blessings', 'invitedBy');
	for (const s of c.story) add(s, 'when', 'title', 'body');
	for (const e of c.events) add(e, 'name', 'description', 'dressCode');
	for (const v of c.venues) add(v, 'name', 'address', 'city', 'notes');
	add(c.closing, 'quote', 'message', 'signoff');
	return slots;
}

/** Convert plain-string localized fields to `{ [defaultLang]: text }` (in place). */
export function toLocalizedObjects(c: InvitationContent): InvitationContent {
	const def = c.languages.default;
	for (const [obj, key] of localizedSlots(c)) {
		const v = obj[key];
		if (typeof v === 'string') obj[key] = v ? { [def]: v } : {};
	}
	return c;
}

function uniqueId(base: string, taken: Set<string>): string {
	const root = base.replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'item';
	if (!taken.has(root)) return root;
	for (let i = 2; ; i++) if (!taken.has(`${root}-${i}`)) return `${root}-${i}`;
}

export function newEvent(content: InvitationContent, kind: InvitationEvent['kind'] = 'other'): InvitationEvent {
	const taken = new Set(content.events.map((e) => e.id));
	const last = [...content.events].sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start)).at(-1);
	return {
		id: uniqueId(kind === 'other' ? 'event' : kind, taken),
		kind,
		name: {},
		date: last?.date ?? new Date().toISOString().slice(0, 10),
		start: '18:00'
	};
}

export function newVenue(content: InvitationContent): Venue {
	const taken = new Set(content.venues.map((v) => v.id));
	return { id: uniqueId('venue', taken), name: {}, address: {} };
}

/** Delete a venue and clear any function that pointed at it. */
export function removeVenue(content: InvitationContent, venueId: string): void {
	content.venues = content.venues.filter((v) => v.id !== venueId);
	for (const e of content.events) if (e.venueId === venueId) delete e.venueId;
}

export function move<T>(list: T[], index: number, by: -1 | 1): void {
	const to = index + by;
	if (to < 0 || to >= list.length) return;
	[list[index], list[to]] = [list[to], list[index]];
}

/** Human label for a zod issue path, e.g. ["events", 1, "date"] → "Events › 2 › Date". */
export function issueLabel(path: PropertyKey[], hostsLabel = 'Couple'): string {
	const names: Record<string, string> = {
		events: 'Events',
		venues: 'Venues',
		story: 'Story',
		hosts: hostsLabel,
		partner1: 'First name',
		partner2: 'Second name',
		languages: 'Languages',
		contacts: 'Contacts',
		rsvp: 'RSVP',
		date: 'Date',
		start: 'Start time',
		end: 'End time',
		name: 'Name',
		venueId: 'Venue',
		city: 'City',
		mapsUrl: 'Map link',
		timezone: 'Time zone',
		title: 'Title',
		design: 'Design',
		theme: 'Theme'
	};
	// Theme fields share names with content fields (text, body), so they get their own labels.
	const themeNames: Record<string, string> = {
		colors: 'Colours',
		fonts: 'Fonts',
		background: 'Background',
		text: 'Text',
		accent: 'Accent',
		surface: 'Cards',
		display: 'Names and headings font',
		body: 'Text font',
		corners: 'Corners',
		ornaments: 'Decorations',
		opening: 'Opening'
	};
	const inTheme = path.includes('theme');
	return path
		.map((p) => (typeof p === 'number' ? String(p + 1) : ((inTheme ? themeNames[String(p)] : undefined) ?? names[String(p)] ?? String(p))))
		.join(' › ');
}
