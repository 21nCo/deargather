import { z } from 'zod';
import { addDays, isTimeZone, wallTimeExists } from './time.ts';
import { contrastProblems, templateProblems, themeColorsSchema, themeSchema } from './theme.ts';

/**
 * Invitation content schema.
 *
 * One schema is shared by every template, the host editor and the MCP server.
 * Templates decide how content looks; they never add their own fields.
 */

export const LANGUAGES = {
	en: { label: 'English', native: 'English' },
	es: { label: 'Spanish', native: 'Español' },
	hi: { label: 'Hindi', native: 'हिन्दी' },
	te: { label: 'Telugu', native: 'తెలుగు' },
	ta: { label: 'Tamil', native: 'தமிழ்' },
	kn: { label: 'Kannada', native: 'ಕನ್ನಡ' },
	ml: { label: 'Malayalam', native: 'മലയാളം' },
	mr: { label: 'Marathi', native: 'मराठी' },
	gu: { label: 'Gujarati', native: 'ગુજરાતી' },
	bn: { label: 'Bengali', native: 'বাংলা' },
	pa: { label: 'Punjabi', native: 'ਪੰਜਾਬੀ' }
} as const;

export type Lang = keyof typeof LANGUAGES;
export const langSchema = z.enum(Object.keys(LANGUAGES) as [Lang, ...Lang[]]);

/**
 * Text that can be written in several languages.
 * A plain string is treated as the invitation's default language.
 */
export const localizedText = z.union([
	z.string().max(4000),
	z.partialRecord(langSchema, z.string().max(4000))
]);
export type LocalizedText = z.infer<typeof localizedText>;

/**
 * Where an image or audio file comes from: a same-site path ("/media/…", "/seed/…") or an
 * https URL. Nothing else (no data:, javascript:, protocol-relative or plain-http URLs).
 */
export const mediaSrc = z
	.string()
	.min(1)
	.max(2048)
	.refine((s) => (s.startsWith('/') && !s.startsWith('//') && !s.includes('\\')) || /^https:\/\/[^/\s]+/.test(s), {
		message: 'Use an uploaded file or an https link'
	});

export const assetSchema = z.object({
	src: mediaSrc,
	alt: z.string().max(300).optional(),
	/** Focal point in percent, used for object-position when cropping. */
	focal: z
		.object({ x: z.number().min(0).max(100), y: z.number().min(0).max(100) })
		.optional()
});
export type Asset = z.infer<typeof assetSchema>;

export const personSchema = z.object({
	/** Short name used in headings and the monogram, e.g. 'Avery'. */
	name: localizedText,
	/** Full name as it should appear on the invitation. */
	fullName: localizedText.optional(),
	/** e.g. 'Daughter of Morgan & Casey'. */
	parents: localizedText.optional(),
	bio: localizedText.optional(),
	photo: assetSchema.optional()
});

export const EVENT_KINDS = [
	'engagement',
	'haldi',
	'mehendi',
	'sangeet',
	'wedding',
	'reception',
	'rehearsal-dinner',
	'ceremony',
	'cocktail-hour',
	'brunch',
	'shower',
	'birthday',
	'graduation',
	'party',
	'other'
] as const;

const isoDate = z.iso.date({ error: 'Use a real date as YYYY-MM-DD' });
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM (24h)');
const slugId = z
	.string()
	.min(1)
	.max(64)
	.regex(/^[a-z0-9][a-z0-9-]*$/, 'Lowercase letters, digits and hyphens');

export const eventSchema = z.object({
	id: slugId,
	kind: z.enum(EVENT_KINDS).default('other'),
	name: localizedText,
	date: isoDate,
	start: hhmm,
	end: hhmm.optional(),
	description: localizedText.optional(),
	dressCode: localizedText.optional(),
	venueId: slugId.optional(),
	/** Highlighted as the main function (used for the countdown). */
	main: z.boolean().optional()
});
export type InvitationEvent = z.infer<typeof eventSchema>;

export const venueSchema = z.object({
	id: slugId,
	name: localizedText,
	address: localizedText,
	city: localizedText.optional(),
	mapsUrl: z.url({ protocol: /^https?$/, hostname: z.regexes.domain }).max(2048).optional(),
	notes: localizedText.optional()
});
export type Venue = z.infer<typeof venueSchema>;

export const DEFAULT_TIME_ZONE = 'Asia/Kolkata';
export const timeZoneSchema = z.string().max(64).refine(isTimeZone, 'Unknown time zone');

export const INVOCATIONS = ['none', 'ganesha', 'om', 'bismillah', 'ik-onkar', 'cross', 'custom'] as const;
export const OCCASIONS = ['wedding', 'engagement', 'birthday', 'baby-shower', 'bridal-shower', 'graduation', 'celebration'] as const;
export type Occasion = (typeof OCCASIONS)[number];

export function isCoupleOccasion(occasion: Occasion): boolean {
	return occasion === 'wedding' || occasion === 'engagement';
}

export const invitationContentSchema = z
	.object({
		version: z.literal(1).default(1),
		region: z.enum(['IN', 'US']).default('IN'),
		occasion: z.enum(OCCASIONS).default('wedding'),
		languages: z
			.object({
				default: langSchema.default('en'),
				available: z.array(langSchema).min(1).default(['en'])
			})
			.default({ default: 'en', available: ['en'] }),
		/** IANA time zone for all event times. */
		timezone: timeZoneSchema.default(DEFAULT_TIME_ZONE),
		hosts: z.object({
			partner1: personSchema,
			partner2: personSchema.optional(),
			/** Overrides the initials shown on the gate medallion, e.g. 'A & J'. */
			monogram: z.string().max(12).optional()
		}),
		invocation: z
			.object({
				kind: z.enum(INVOCATIONS).default('none'),
				text: localizedText.optional()
			})
			.default({ kind: 'none' }),
		/** Line on the gate, e.g. 'Our families invite you'. */
		gateLine: localizedText.optional(),
		headline: localizedText.optional(),
		welcome: localizedText.optional(),
		cover: assetSchema.optional(),
		families: z
			.object({
				blessings: localizedText.optional(),
				invitedBy: localizedText.optional()
			})
			.optional(),
		story: z
			.array(
				z.object({
					when: localizedText.optional(),
					title: localizedText,
					body: localizedText.optional(),
					photo: assetSchema.optional()
				})
			)
			.max(12)
			.default([]),
		events: z.array(eventSchema).min(1).max(20),
		venues: z.array(venueSchema).max(20).default([]),
		gallery: z.array(assetSchema).max(40).default([]),
		music: z
			.object({
				src: mediaSrc,
				title: z.string().max(200).optional(),
				credit: z.string().max(300).optional()
			})
			.optional(),
		closing: z
			.object({
				quote: localizedText.optional(),
				message: localizedText.optional(),
				signoff: localizedText.optional()
			})
			.optional(),
		rsvp: z
			.object({
				enabled: z.boolean().default(true),
				deadline: isoDate.optional(),
				allowPlusOnes: z.boolean().default(true),
				maxPlusOnes: z.number().int().min(0).max(20).default(4),
				mealOptions: z.array(z.string().max(60)).max(10).default(['Vegetarian', 'Non-vegetarian', 'Jain'])
			})
			.default({
				enabled: true,
				allowPlusOnes: true,
				maxPlusOnes: 4,
				mealOptions: ['Vegetarian', 'Non-vegetarian', 'Jain']
			}),
		contacts: z
			.array(z.object({ name: z.string().max(100), role: z.string().max(100).optional(), phone: z.string().max(30) }))
			.max(6)
			.default([])
	})
	.superRefine((c, ctx) => {
		const venueIds = new Set(c.venues.map((v) => v.id));
		c.events.forEach((e, i) => {
			if (e.venueId && !venueIds.has(e.venueId)) {
				ctx.addIssue({
					code: 'custom',
					path: ['events', i, 'venueId'],
					message: `Unknown venue '${e.venueId}'`
				});
			}
		});
		if (isTimeZone(c.timezone)) {
			c.events.forEach((e, i) => {
				// zod still runs this refinement when field formats failed; only convert well-formed values.
				if (!isoDate.safeParse(e.date).success || !hhmm.safeParse(e.start).success) return;
				if (e.end !== undefined && !hhmm.safeParse(e.end).success) return;
				for (const key of ['start', 'end'] as const) {
					const time = e[key];
					const date = key === 'end' && e.end && e.end <= e.start ? addDays(e.date, 1) : e.date;
					if (time && !wallTimeExists(date, time, c.timezone)) {
						ctx.addIssue({
							code: 'custom',
							path: ['events', i, key],
							message: `${time} does not exist on ${date} in ${c.timezone} (clock change)`
						});
					}
				}
			});
		}
		const eventIds = c.events.map((e) => e.id);
		if (new Set(eventIds).size !== eventIds.length) {
			ctx.addIssue({ code: 'custom', path: ['events'], message: 'Event ids must be unique' });
		}
		if (new Set(c.languages.available).size !== c.languages.available.length) {
			ctx.addIssue({ code: 'custom', path: ['languages', 'available'], message: 'Languages must not repeat' });
		}
		if (!c.languages.available.includes(c.languages.default)) {
			ctx.addIssue({
				code: 'custom',
				path: ['languages', 'available'],
				message: 'Available languages must include the default language'
			});
		}
	});

export type InvitationContent = z.infer<typeof invitationContentSchema>;
export type Region = InvitationContent['region'];
export type InvitationContentInput = z.input<typeof invitationContentSchema>;

export const TEMPLATE_IDS = ['cinematic', 'floral', 'traditional', 'minimal'] as const;
export type TemplateId = (typeof TEMPLATE_IDS)[number];

export const designSchema = z.object({
	template: z.enum(TEMPLATE_IDS),
	/** Template-specific palette name; each template defines its own options. */
	palette: z.string().max(40).optional(),
	/** Omit to keep the layout's original decorations. */
	ornamentSet: z.enum(['temple', 'plain']).optional(),
	animations: z.enum(['full', 'subtle', 'none']).default('full'),
	/** The host's own colours and fonts, on top of the template and palette. */
	theme: themeSchema.optional()
}).superRefine((d, ctx) => {
	const colors = d.theme?.colors;
	// Template rules assume the theme's own contrast holds (as the editor shows them).
	if (!colors || !themeColorsSchema.safeParse(colors).success || contrastProblems(colors).length) return;
	for (const p of templateProblems(d.template, colors)) {
		ctx.addIssue({ code: 'custom', path: ['theme', 'colors', p.field], message: p.message });
	}
});
export type Design = z.infer<typeof designSchema>;
