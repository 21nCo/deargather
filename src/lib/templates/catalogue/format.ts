import { z } from 'zod';
import {
	designSchema,
	EVENT_KINDS,
	eventSchema,
	INVOCATIONS,
	invitationContentSchema,
	langSchema,
	localizedText,
	mediaSrc,
	OCCASIONS
} from '#lib/invitation/schema.ts';
import { themeColorsSchema, themeFontsSchema, themeSchema } from '#lib/invitation/theme.ts';

/**
 * Template format: a template is a JSON file that chooses a layout (see `../registry.ts`), its look,
 * suggested wording and the tags hosts browse by. Layouts are code, templates are data.
 *
 * These rules apply to templates only. Stored invitations are checked by `invitationContentSchema`
 * and `designSchema`, which are reused here and never made stricter.
 */

export const MAX_TEMPLATE_BYTES = 64 * 1024;

/** Lowercase letters, digits and hyphens, as for ids inside an invitation. */
const tag = eventSchema.shape.id;

/** Always keyed by language, so a template's text is never taken for the host's default language. */
const text = localizedText.options[1];

/** Only files that ship with the site: no other site, no uploads (`/media/…`), no `..` segments. */
const templateMedia = mediaSrc.regex(/^\/seed(?:\/[\w-][\w.-]*)+$/, 'Use a path under /seed/');

/** The invitation's design rules, but refusing unknown fields instead of dropping them. */
const design = designSchema
	.safeExtend({
		theme: themeSchema
			.safeExtend({ colors: themeColorsSchema.strict().optional(), fonts: themeFontsSchema.strict().optional() })
			.strict()
			.optional()
	})
	.strict();

/** Named as in the invitation. People, dates, venues, contacts, photos and languages are the host's, so they have no field here. */
const wording = z.strictObject({
	invocation: z.strictObject({ kind: z.enum(INVOCATIONS), text: text.optional() }).optional(),
	/** The opening line. */
	gateLine: text.optional(),
	welcome: text.optional(),
	families: z.strictObject({ blessings: text.optional(), invitedBy: text.optional() }).optional(),
	closing: z.strictObject({ quote: text.optional(), message: text.optional(), signoff: text.optional() }).optional(),
	events: z.array(z.strictObject({ kind: z.enum(EVENT_KINDS), name: text })).max(20).optional(),
	mealOptions: invitationContentSchema.shape.rsvp.unwrap().shape.mealOptions.unwrap().optional()
});

const credit = z.strictObject({
	/** The motif, photo or quotation. */
	title: z.string().min(1).max(200),
	author: z.string().min(1).max(200),
	license: z.string().min(1).max(200),
	source: z.string().min(1).max(500),
	media: templateMedia.optional()
});

export const templateSchema = z
	.strictObject({
		/** Never changed once published. */
		id: tag,
		/** Counts this template's own revisions. */
		version: z.int().min(1),
		name: z.string().min(1).max(60),
		occasions: z.array(z.enum(OCCASIONS)).min(1).max(OCCASIONS.length),
		/** Left out when the template belongs to no tradition. */
		tradition: tag.optional(),
		styles: z.array(tag).max(10),
		/** The languages the wording is written in. */
		languages: z.array(langSchema).min(1).max(langSchema.options.length),
		design,
		wording,
		credits: z.array(credit).max(50),
		/** Only `ready` is offered to hosts; `retired` is kept for good but no longer offered. */
		status: z.enum(['draft', 'ready', 'retired'])
	})
	.superRefine((template, ctx) => {
		const languages = new Set<string>(template.languages);
		for (const [path, value] of strings(template)) {
			const message = textProblem(value);
			if (message) ctx.addIssue({ code: 'custom', path, message });
		}
		for (const [path] of strings(template.wording, ['wording'])) {
			const lang = path.at(-1);
			if (langSchema.safeParse(lang).success && !languages.has(String(lang))) {
				ctx.addIssue({ code: 'custom', path, message: `Add '${lang}' to the template's languages` });
			}
		}
	});
export type Template = z.infer<typeof templateSchema>;

type Path = (string | number)[];

/** Every string in a checked value, with where it is. */
function* strings(value: unknown, path: Path = []): Generator<[Path, string]> {
	if (typeof value === 'string') yield [path, value];
	else if (Array.isArray(value)) for (const [i, v] of value.entries()) yield* strings(v, [...path, i]);
	else if (value && typeof value === 'object') for (const [k, v] of Object.entries(value)) yield* strings(v, [...path, k]);
}

function textProblem(value: string): string | undefined {
	if (/<[\p{L}/!?]/u.test(value)) return 'Text cannot contain markup';
	if (/\b(?:javascript|data):/i.test(value)) return 'Text cannot contain a javascript: or data: address';
	if (/\/media\//i.test(value)) return 'A template cannot point to an uploaded file';
}

export interface TemplateProblem {
	/** Where it is, e.g. `wording.events.0.name.en`; `template` for the file as a whole. */
	field: string;
	message: string;
}
export type TemplateCheck = { ok: true; template: Template } | { ok: false; problems: TemplateProblem[] };

/** Checks a template's JSON text. The size limit comes first, and the rest takes time linear in the size. */
export function checkTemplate(source: string): TemplateCheck {
	const whole = (message: string): TemplateCheck => ({ ok: false, problems: [{ field: 'template', message }] });
	if (source.length > MAX_TEMPLATE_BYTES || new TextEncoder().encode(source).length > MAX_TEMPLATE_BYTES) {
		return whole('A template can be at most 64 KB');
	}
	let data: unknown;
	try {
		data = JSON.parse(source);
	} catch {
		return whole('A template must be valid JSON');
	}
	const result = templateSchema.safeParse(data);
	if (result.success) return { ok: true, template: result.data };
	return {
		ok: false,
		problems: result.error.issues.flatMap((issue) => {
			// An unknown field is reported on its parent; name the field itself.
			if (issue.code === 'unrecognized_keys') {
				return issue.keys.map((key) => ({ field: [...issue.path, key].join('.'), message: 'Unknown field' }));
			}
			return [{ field: issue.path.join('.') || 'template', message: issue.message }];
		})
	};
}
