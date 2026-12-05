import { z } from 'zod';
import { contrastRatio, formatOklch, parseColorToOklch } from '@uifn/tokens';

/**
 * Custom themes: a host's (or agent's) own colours and fonts on top of a template.
 *
 * A theme is data only: colours are #rrggbb values and fonts come from a curated list, so a theme
 * can never inject CSS or markup into a guest page. Templates read the resulting values as CSS
 * variables (see `themeTokens` and `templates/theme-vars.ts`).
 */

/** Scripts the curated fonts don't draw, covered by these fallbacks in every font stack. */
export const SCRIPT_FALLBACKS = [
	'Noto Serif Devanagari',
	'Noto Serif Telugu',
	'Noto Serif Tamil',
	'Noto Serif Kannada',
	'Noto Serif Malayalam',
	'Noto Serif Gujarati',
	'Noto Serif Bengali',
	'Noto Serif Gurmukhi'
] as const;

export interface ThemeFont {
	label: string;
	/** CSS family name. */
	family: string;
	/** Generic family at the end of the stack. */
	generic: 'serif' | 'sans-serif' | 'cursive';
	/** What the font suits: names and headings (display), running text (body), or both. */
	use: 'display' | 'body' | 'both';
	note: string;
}

export const THEME_FONTS = {
	cinzel: { label: 'Cinzel', family: 'Cinzel', generic: 'serif', use: 'display', note: 'Roman inscription capitals; grand and formal.' },
	'cormorant-garamond': {
		label: 'Cormorant Garamond',
		family: 'Cormorant Garamond',
		generic: 'serif',
		use: 'both',
		note: 'Elegant high-contrast serif.'
	},
	'playfair-display': {
		label: 'Playfair Display',
		family: 'Playfair Display',
		generic: 'serif',
		use: 'display',
		note: 'Bold, editorial serif for names and headings.'
	},
	marcellus: { label: 'Marcellus', family: 'Marcellus', generic: 'serif', use: 'display', note: 'Flared classical capitals; calm and refined.' },
	'yatra-one': {
		label: 'Yatra One',
		family: 'Yatra One',
		generic: 'serif',
		use: 'display',
		note: 'Brush-like Devanagari-style lettering; festive and traditional.'
	},
	'pinyon-script': {
		label: 'Pinyon Script',
		family: 'Pinyon Script',
		generic: 'cursive',
		use: 'display',
		note: 'Formal copperplate script. Names only: hard to read in long text.'
	},
	'great-vibes': {
		label: 'Great Vibes',
		family: 'Great Vibes',
		generic: 'cursive',
		use: 'display',
		note: 'Flowing romantic script. Names only.'
	},
	lora: { label: 'Lora', family: 'Lora', generic: 'serif', use: 'both', note: 'Warm, very readable serif.' },
	inter: { label: 'Inter', family: 'Inter Variable', generic: 'sans-serif', use: 'body', note: 'Clean modern sans-serif.' }
} as const satisfies Record<string, ThemeFont>;

export type ThemeFontId = keyof typeof THEME_FONTS;
const FONT_IDS = Object.keys(THEME_FONTS) as [ThemeFontId, ...ThemeFontId[]];

/** The CSS font-family value for a curated font: the font, every Indian-script fallback, then the generic family. */
export function fontStack(id: ThemeFontId): string {
	const f: ThemeFont = THEME_FONTS[id];
	return [f.family, ...SCRIPT_FALLBACKS].map((n) => `'${n}'`).join(', ') + `, ${f.generic}`;
}

/** WCAG 2 contrast minimums the theme's colours must meet. */
export const CONTRAST = {
	/** Body text on the background and on the surface (WCAG AA). */
	text: 4.5,
	/** Accent (headings, ornaments, button fills) against the background (WCAG AA for large text and UI parts). */
	accent: 3,
	/** Text on accent-filled buttons. */
	onAccent: 4.5
} as const;

const hex = z
	.string()
	.regex(/^#[0-9a-fA-F]{6}$/, 'Use a 6-digit hex colour like #9c4552')
	.describe('A colour as #rrggbb.');

export const themeColorsSchema = z.object({
	background: hex.describe('Page background, e.g. #fbf5f0.'),
	text: hex.describe('Main text colour, e.g. #3b2a2a. Needs 4.5:1 contrast with the background (and the surface).'),
	accent: hex.describe('Headings, ornaments and buttons, e.g. #9c4552. Needs 3:1 contrast with the background.'),
	surface: hex.optional().describe('Cards and panels. Defaults to a shade between background and text.')
});
export type ThemeColors = z.infer<typeof themeColorsSchema>;

export const themeFontsSchema = z.object({
	display: z.enum(FONT_IDS).optional().describe('Names and headings.'),
	body: z.enum(FONT_IDS).optional().describe('Running text. Script fonts are not allowed here.')
});

export const THEME_CORNERS = ['sharp', 'soft', 'round'] as const;
export const THEME_ORNAMENTS = ['full', 'light', 'none'] as const;
export const THEME_OPENINGS = ['template', 'none'] as const;

export const themeSchema = z
	.object({
		colors: themeColorsSchema.optional(),
		fonts: themeFontsSchema.optional(),
		corners: z.enum(THEME_CORNERS).optional().describe('Cards and buttons: sharp, soft or round. Leave out for the template\'s own.'),
		ornaments: z
			.enum(THEME_ORNAMENTS)
			.optional()
			.describe('Decorations (flowers, toran, kolam, grain): full (the template\'s own, default), light or none.'),
		opening: z
			.enum(THEME_OPENINGS)
			.optional()
			.describe('template: the template\'s opening (doors, envelope, curtain, cover); none: guests land straight on the invitation.')
	})
	.superRefine((theme, ctx) => {
		const body = theme.fonts?.body;
		if (body && THEME_FONTS[body].use === 'display') {
			ctx.addIssue({ code: 'custom', path: ['fonts', 'body'], message: `${THEME_FONTS[body].label} is for names and headings, not running text` });
		}
		if (theme.colors && themeColorsSchema.safeParse(theme.colors).success) {
			for (const problem of contrastProblems(theme.colors)) {
				ctx.addIssue({ code: 'custom', path: ['colors', problem.field], message: problem.message });
			}
		}
	});
export type Theme = z.infer<typeof themeSchema>;

// ---- Colour maths ----------------------------------------------------------------------------

type Rgb = [number, number, number];

function rgb(h: string): Rgb {
	const n = parseInt(h.slice(1), 16);
	return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function toHex([r, g, b]: Rgb): string {
	return '#' + [r, g, b].map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('');
}

/** `a` mixed with `b`, `t` (0–1) of the way towards `b`, in sRGB like CSS color-mix. */
export function mix(a: string, b: string, t: number): string {
	const x = rgb(a);
	const y = rgb(b);
	return toHex([x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t]);
}

/** `#rrggbb` at an opacity, as a CSS rgb() value. */
export function alpha(h: string, a: number): string {
	const [r, g, b] = rgb(h);
	return `rgb(${r} ${g} ${b} / ${a})`;
}

/** WCAG 2 contrast ratio of two #rrggbb colours. */
export function contrast(a: string, b: string): number {
	return contrastRatio(formatOklch(parseColorToOklch(a)), formatOklch(parseColorToOklch(b)));
}

/** Relative luminance (WCAG 2) of a #rrggbb colour. */
function luminance(h: string): number {
	const [r, g, b] = rgb(h).map((v) => {
		const c = v / 255;
		return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
	});
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** The WCAG 2 contrast ratio without rounding, for checks that must not pass on a rounded value. */
export function exactContrast(a: string, b: string): number {
	const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
	return (x + 0.05) / (y + 0.05);
}

/** Whether white text reads better on it than black. */
export function isDarkColor(h: string): boolean {
	return contrast(h, '#000000') < contrast(h, '#ffffff');
}

/** The colour closest to `from` along the way to `towards` that reaches `min` contrast with `against`. */
export function reach(from: string, towards: string, against: string | string[], min: number, measure = contrast): string {
	const all = Array.isArray(against) ? against : [against];
	const ok = (c: string) => all.every((a) => measure(c, a) >= min);
	if (ok(from)) return from;
	for (let t = 0.05; t < 1; t += 0.05) {
		const c = mix(from, towards, t);
		if (ok(c)) return c;
	}
	return towards;
}

/** Of white, black and `preferred`, the colour that reads best on `fill`. */
function onColor(fill: string, preferred: string, measure = contrast): string {
	if (measure(preferred, fill) >= CONTRAST.onAccent) return preferred;
	return measure('#ffffff', fill) >= measure('#000000', fill) ? '#ffffff' : '#000000';
}

/** Colours along a CSS gradient from `a` to `b` (sRGB interpolation), ends included. */
export function blend(a: string, b: string, steps = 20): string[] {
	return Array.from({ length: steps + 1 }, (_, i) => mix(a, b, i / steps));
}

const fmt = (n: number) => `${Math.floor(n * 100) / 100}:1`;

/** Contrast rules the colours break, with messages an agent or host can act on. */
export function contrastProblems(c: ThemeColors): { field: keyof ThemeColors; message: string }[] {
	const out: { field: keyof ThemeColors; message: string }[] = [];
	const text = contrast(c.text, c.background);
	if (text < CONTRAST.text) {
		out.push({ field: 'text', message: `Text needs ${CONTRAST.text}:1 contrast with the background; it has ${fmt(text)}` });
	}
	if (c.surface) {
		// Some sections fade from the background to the surface, so the text must read across the blend.
		const s = Math.min(...blend(c.background, c.surface).map((g) => contrast(c.text, g)));
		if (s < CONTRAST.text) {
			out.push({ field: 'surface', message: `Text needs ${CONTRAST.text}:1 contrast with the cards and with blends of cards and background; it has ${fmt(s)}` });
		}
	}
	const accent = contrast(c.accent, c.background);
	if (accent < CONTRAST.accent) {
		out.push({ field: 'accent', message: `The accent needs ${CONTRAST.accent}:1 contrast with the background; it has ${fmt(accent)}` });
	}
	const on = Math.max(contrast('#ffffff', c.accent), contrast('#000000', c.accent));
	if (on < CONTRAST.onAccent) {
		out.push({ field: 'accent', message: `No text colour is readable on the accent (best ${fmt(on)}); pick a darker or lighter accent` });
	}
	return out;
}

/**
 * The fixed panels Cinematic draws behind text on dark themes (door wood, story cards and the film
 * strip behind them), including the doors' top under their soft highlight (#2a1610 lit by 6% warm light).
 * Light themes draw their own (see `cinematicGate`).
 */
export const CINEMATIC_PANELS = ['#0c0a09', '#15100d', '#1d1612', '#2a1610', '#2a201a', '#372117'];

/** The warm highlight Cinematic lays over the top of its doors (6% of this colour). */
const DOOR_GLOW = '#ffd28c';
/**
 * Peak opacity of the gold sheen across the doors' arches on light themes (dark themes keep 0.18).
 * Gate text crosses it, so the gate's grounds include each door shade lightened this much towards
 * white: the sheen is never lighter than white, so that bounds the real sheened colour.
 */
export const DOOR_SHEEN = 0.06;
/** The gold of Cinematic's door carving, medallion and gate button on light themes, before contrast. */
const GATE_GOLD = '#e6b75c';
const GATE_GOLD_2 = '#f4d394';

/** Cinematic's opening on a light theme: door wood in a deep shade of the accent, carved in gold. */
export interface CinematicGate {
	/** The door's vertical gradient. */
	doorTop: string;
	doorMid: string;
	doorBottom: string;
	/** Behind the doors, seen as they open. */
	gateBg: string;
	/** The medallion's disc. */
	disc: string;
	/** The invocation and gate line. */
	ink: string;
	/** Carving, the medallion's ring and ring text. */
	gold: string;
	/** The monogram, the door pull and the light end of the button. */
	gold2: string;
	/** Text on the gold button. */
	onGold: string;
	/** Every shade text sits on in the gate: the door gradient (lit at the top, and under the arch sheen) and the disc. */
	grounds: string[];
}

/**
 * The gate colours for a light theme; undefined on dark themes, which keep Cinematic's dark brown
 * doors so existing invitations look the same. Text and carving meet 4.5:1 on every door shade.
 */
export function cinematicGate(t: ThemeTokens): CinematicGate | undefined {
	if (t.dark) return undefined;
	// A shade of the accent dark enough that light text reads well on it, even at the lit top.
	const doorMid = reach(t.accent, '#000000', '#ffffff', 7, exactContrast);
	const doorTop = mix(doorMid, '#ffffff', 0.08);
	const doorBottom = mix(doorMid, '#000000', 0.3);
	const disc = mix(doorMid, '#000000', 0.38);
	const shades = [...blend(doorTop, doorMid, 10), ...blend(doorMid, doorBottom, 10), mix(doorTop, DOOR_GLOW, 0.06)];
	const grounds = [...new Set([...shades, ...shades.map((g) => mix(g, '#ffffff', DOOR_SHEEN)), disc])];
	const gold = reach(GATE_GOLD, '#ffffff', grounds, CONTRAST.text, exactContrast);
	const gold2 = reach(GATE_GOLD_2, '#ffffff', grounds, CONTRAST.text, exactContrast);
	// The button fades from gold2 to gold, so its text must read across the whole fade.
	const fill = blend(gold2, gold, 10);
	const onGold = [disc, '#000000'].find((c) => fill.every((f) => exactContrast(c, f) >= CONTRAST.onAccent)) ?? '#000000';
	return {
		doorTop,
		doorMid,
		doorBottom,
		gateBg: mix(doorMid, '#000000', 0.5),
		disc,
		ink: reach(t.bg, '#ffffff', grounds, CONTRAST.text, exactContrast),
		gold,
		gold2,
		onGold,
		grounds
	};
}

/** Rules a template adds on top of the theme's own, for valid #rrggbb colours. */
export function templateProblems(template: string, c: ThemeColors): { field: keyof ThemeColors; message: string }[] {
	if (template !== 'cinematic') return [];
	const t = themeTokens(c);
	// Muted text and the accent are derived to suit the panels (see cinematicColors); the text can't be.
	const text = Math.min(...cinematicGrounds(t).map((g) => contrast(c.text, g)));
	if (text < CONTRAST.text) {
		return [
			t.dark
				? { field: 'text', message: `Cinematic draws its doors and story cards in dark brown: text needs ${CONTRAST.text}:1 on them; it has ${fmt(text)}` }
				: { field: 'text', message: `Text needs ${CONTRAST.text}:1 on Cinematic's cards; it has ${fmt(text)}` }
		];
	}
	// Light themes paint the doors in a deep shade of the accent: gate text and carving must read on it.
	const gate = cinematicGate(t);
	if (!gate) return [];
	const worst = Math.min(...[gate.ink, gate.gold, gate.gold2].flatMap((x) => gate.grounds.map((g) => exactContrast(x, g))));
	if (worst < CONTRAST.text) {
		return [{ field: 'accent', message: `Cinematic paints its doors in a deep shade of the accent: the gate's text needs ${CONTRAST.text}:1 on them; it has ${fmt(worst)}. Pick a deeper accent` }];
	}
	// Light Cinematic is new, so it can hold every colour it draws to the exact (unrounded) minimums
	// without refusing themes saved before.
	const grounds = cinematicGrounds(t);
	const c2 = cinematicColors(t);
	const low = (fg: string, bgs: string[], min: number) => bgs.some((g) => exactContrast(fg, g) < min);
	if (low(c.text, grounds, CONTRAST.text) || low(c2.muted, grounds, CONTRAST.text) || low(c2.error, grounds, CONTRAST.text)) {
		return [{ field: 'text', message: `Text needs ${CONTRAST.text}:1 on Cinematic's page and cards; pick a darker text colour` }];
	}
	if (
		low(c2.accentText, grounds, CONTRAST.text) ||
		low(c2.onAccentText, [c2.accentText], CONTRAST.onAccent) ||
		low(c.accent, [c.background], CONTRAST.accent) ||
		low(gate.onGold, blend(gate.gold2, gate.gold, 10), CONTRAST.onAccent)
	) {
		return [{ field: 'accent', message: `The accent needs ${CONTRAST.accent}:1 on the background and its text ${CONTRAST.text}:1 on Cinematic's page and cards; pick a deeper accent` }];
	}
	return [];
}

/**
 * Where Cinematic draws text: the theme's grounds, and event cards lit 3.5% white at the top; on dark
 * themes also its fixed panels (light themes draw the story cards in the surface colour).
 */
function cinematicGrounds(t: ThemeTokens): string[] {
	return [...t.grounds, ...(t.dark ? CINEMATIC_PANELS : []), mix(t.surface, '#ffffff', 0.035)];
}

/** Cinematic's muted and accent text, readable on the theme's grounds and on its panels. */
export function cinematicColors(t: ThemeTokens): { muted: string; accentText: string; onAccentText: string; error: string } {
	const grounds = cinematicGrounds(t);
	// Light Cinematic is validated on exact ratios (see templateProblems), so it derives on them too.
	const measure = t.dark ? contrast : exactContrast;
	const accentText = reach(t.accentText, t.ink, grounds, CONTRAST.text, measure);
	return {
		muted: reach(t.muted, t.ink, grounds, CONTRAST.text, measure),
		accentText,
		onAccentText: onColor(accentText, t.bg, measure),
		// Dark themes keep the shared error colour, as before.
		error: t.dark ? t.error : reach(t.error, t.ink, grounds, CONTRAST.text, measure)
	};
}

/** Every colour a template needs, derived from a valid theme's colours. */
export interface ThemeTokens {
	dark: boolean;
	/** Every background text can sit on: background, surface, paper, the blends between them and their hover tint. */
	grounds: string[];
	bg: string;
	surface: string;
	/** Raised cards and paper, a little further from the background than `surface`. */
	paper: string;
	ink: string;
	/** Secondary text: still meets 4.5:1 on the background, the surface and paper. */
	muted: string;
	accent: string;
	/** The accent, adjusted to meet 4.5:1 on the background, surface and paper where it is used for small text or as a fill. */
	accentText: string;
	/** Text on fills of `accentText`. */
	onAccentText: string;
	/** A lighter (on dark) or deeper (on light) accent for highlights. */
	accent2: string;
	/** Text on fills of the raw accent. */
	onAccent: string;
	/** A deep shade of the accent that light text reads on (Traditional's curtain and bands). */
	silk: string;
	line: string;
	hover: string;
	chip: string;
	error: string;
}

export function themeTokens(c: ThemeColors): ThemeTokens {
	const dark = isDarkColor(c.background);
	const readsOnAll = (grounds: string[]) => grounds.every((g) => contrast(c.text, g) >= CONTRAST.text);
	// Cards and paper move back towards the background until the text reads on them, including
	// across the gradients templates draw between background, cards and paper; else they fall
	// back to the background itself.
	let surface = c.surface ?? reach(mix(c.background, c.text, 0.05), c.background, c.text, CONTRAST.text);
	if (!readsOnAll(blend(c.background, surface))) surface = c.background;
	let paper = reach(mix(c.background, dark ? c.text : '#ffffff', dark ? 0.08 : 0.6), c.background, c.text, CONTRAST.text);
	if (!readsOnAll([...blend(c.background, paper), ...blend(paper, surface)])) paper = c.background;
	// Every text colour derived from the theme reads on all of those grounds; the text colour
	// itself always does, so moving towards it always ends somewhere readable.
	// Hover and focus tint the accent over those grounds: as strongly as the text still reads.
	const plain = [c.background, surface, paper];
	const hoverAlpha = [0.08, 0.06, 0.04, 0.02].find((a) => readsOnAll(plain.map((g) => mix(g, c.accent, a)))) ?? 0;
	const grounds = [
		...new Set([
			...blend(c.background, surface, 10),
			...blend(c.background, paper, 10),
			...blend(paper, surface, 10),
			...plain.map((g) => mix(g, c.accent, hoverAlpha))
		])
	];
	const accentText = reach(c.accent, c.text, grounds, CONTRAST.text);
	return {
		dark,
		grounds,
		bg: c.background,
		surface,
		paper,
		ink: c.text,
		muted: reach(mix(c.text, c.background, 0.35), c.text, grounds, CONTRAST.text),
		accent: c.accent,
		accentText,
		onAccentText: onColor(accentText, c.background),
		accent2: mix(c.accent, dark ? '#ffffff' : '#000000', 0.3),
		onAccent: onColor(c.accent, c.background),
		silk: reach(c.accent, '#000000', '#ffffff', 5.5),
		line: alpha(c.accent, 0.3),
		hover: hoverAlpha ? alpha(c.accent, hoverAlpha) : 'transparent',
		// Opaque: the language chips float over photos, which could be any colour.
		chip: c.background,
		error: reach(dark ? '#ff9d8f' : '#b42318', c.text, grounds, CONTRAST.text)
	};
}

/** Options and rules for agents and the editor. */
export function themeOptions() {
	return {
		fonts: Object.entries(THEME_FONTS).map(([id, f]) => ({ id, label: f.label, use: f.use, note: f.note })),
		colors: {
			fields: {
				background: 'Page background',
				text: 'Main text',
				accent: 'Headings, ornaments and buttons',
				surface: 'Cards and panels (optional)'
			},
			format: '#rrggbb',
			contrast: {
				textOnBackground: CONTRAST.text,
				textOnSurface: CONTRAST.text,
				accentOnBackground: CONTRAST.accent,
				textOnAccent: CONTRAST.onAccent
			}
		},
		corners: { sharp: 'Square cards and buttons', soft: 'Gently rounded', round: 'Rounded cards and pill buttons' },
		ornaments: { full: 'The template\'s decorations (default)', light: 'Fewer decorations', none: 'No decorations' },
		opening: { template: 'The template\'s opening animation (default)', none: 'No opening screen: guests land on the invitation' },
		scripts:
			'Every font falls back to Noto Serif for Devanagari, Telugu, Tamil, Kannada, Malayalam, Gujarati, Bengali and Gurmukhi, so all supported languages render.'
	};
}
