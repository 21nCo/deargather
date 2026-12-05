import { describe, expect, it } from 'vitest';
import { designSchema } from './schema.ts';
import { CINEMATIC_PANELS, CONTRAST, cinematicGate, contrast, exactContrast, contrastProblems, mix, templateProblems, fontStack, themeSchema, themeTokens, type ThemeColors } from './theme.ts';
import { themeStyle } from '../templates/theme-vars.ts';
import { findSeedInvitation } from '../server/seed.ts';

const light: ThemeColors = { background: '#f6f1e7', text: '#2b2118', accent: '#1f5f5b' };
const dark: ThemeColors = { background: '#101418', text: '#e9e4da', accent: '#d4a64a' };

/** Deterministic pseudo-random colours. */
function* colours(seed: number, n: number): Generator<string> {
	let x = seed;
	for (let i = 0; i < n; i++) {
		x = (Math.imul(x, 1103515245) + 12345) >>> 0;
		yield '#' + (x & 0xffffff).toString(16).padStart(6, '0');
	}
}

/** A style string as a map of custom properties. */
function vars(css: string): Record<string, string> {
	return Object.fromEntries(css.split('; ').map((d) => d.split(': ') as [string, string]));
}

describe('theme schema', () => {
	it('accepts readable colours and curated fonts', () => {
		expect(themeSchema.safeParse({ colors: light, fonts: { display: 'playfair-display', body: 'lora' } }).success).toBe(true);
		expect(themeSchema.safeParse({ colors: dark }).success).toBe(true);
	});

	it('rejects anything but #rrggbb colours and listed fonts', () => {
		for (const background of ['red', '#fff', 'url(x)', '#12345g', '#f6f1e7;color:red']) {
			expect(themeSchema.safeParse({ colors: { ...light, background } }).success).toBe(false);
		}
		expect(themeSchema.safeParse({ fonts: { display: 'Comic Sans' } }).success).toBe(false);
		expect(themeSchema.safeParse({ colors: light, css: 'body{}' }).data).not.toHaveProperty('css');
	});

	it('keeps script fonts out of running text', () => {
		const r = themeSchema.safeParse({ fonts: { body: 'pinyon-script' } });
		expect(r.success).toBe(false);
		expect(r.error!.issues[0].path).toEqual(['fonts', 'body']);
	});

	it('softens the hover tint until the text still reads on it', () => {
		const t = themeTokens({ background: '#ffffff', text: '#767676', accent: '#000000' });
		expect(t.hover).toBe('transparent');
		expect(themeTokens(light).hover).toMatch(/\/ 0\.0[2-8]\)$/);
	});

	it('rejects cards whose blend with the background loses the text', () => {
		// Both ends read, but the fade from white to black passes through grey.
		const r = themeSchema.safeParse({ colors: { background: '#ffffff', text: '#767676', accent: '#000000', surface: '#000000' } });
		expect(r.success).toBe(false);
		expect(r.error!.issues[0].path).toEqual(['colors', 'surface']);
	});

	it('explains each contrast failure', () => {
		const r = themeSchema.safeParse({ colors: { background: '#ffffff', text: '#bbbbbb', accent: '#eeeeee', surface: '#cccccc' } });
		expect(r.success).toBe(false);
		const paths = r.error!.issues.map((i) => i.path.join('.'));
		expect(paths).toEqual(expect.arrayContaining(['colors.text', 'colors.surface', 'colors.accent']));
		expect(r.error!.issues[0].message).toMatch(/4\.5:1.*has 1\.\d+:1/);
	});

	it('takes light and dark backgrounds on Cinematic, within its contrast rules', () => {
		expect(designSchema.safeParse({ template: 'cinematic', theme: { colors: light } }).success).toBe(true);
		expect(designSchema.safeParse({ template: 'cinematic', theme: { colors: dark } }).success).toBe(true);
		expect(designSchema.safeParse({ template: 'floral', theme: { colors: light } }).success).toBe(true);
		// Grey counts as dark, but black text would vanish on Cinematic's near-black doors and cards.
		const grey = designSchema.safeParse({ template: 'cinematic', theme: { colors: { background: '#757575', text: '#000000', accent: '#000000' } } });
		expect(grey.success).toBe(false);
		expect(grey.error!.issues.map((i) => i.path.join('.'))).toEqual(['theme.colors.text']);
		// Grey text that reads on black (5.9:1) but not on the lit top of the doors.
		expect(designSchema.safeParse({ template: 'cinematic', theme: { colors: { background: '#000000', text: '#888888', accent: '#c9a35f' } } }).success).toBe(false);
		// Text that reads on the event cards but not on their lit top edge.
		const lit = designSchema.safeParse({ template: 'cinematic', theme: { colors: { background: '#000000', text: '#92928a', accent: '#a07040', surface: '#262626' } } });
		expect(lit.success).toBe(false);
		// Lighter grey text passes; its muted shade is derived to suit the panels too.
		expect(designSchema.safeParse({ template: 'cinematic', theme: { colors: { background: '#000000', text: '#969696', accent: '#c9a35f' } } }).success).toBe(true);
	});
});

describe('Cinematic on a light theme', () => {
	const ivory: ThemeColors = { background: '#f8f2e9', text: '#2e1229', accent: '#6e2a5f', surface: '#fffaf3' };

	it('paints the doors in a deep shade of the accent with readable gold and light text', () => {
		const gate = cinematicGate(themeTokens(ivory))!;
		expect(gate.doorMid).toBe('#6e2a5f');
		expect(gate.ink).toBe(ivory.background);
		for (const g of gate.grounds) {
			for (const fg of [gate.ink, gate.gold, gate.gold2]) expect(contrast(fg, g)).toBeGreaterThanOrEqual(CONTRAST.text);
		}
		expect(contrast(gate.onGold, gate.gold)).toBeGreaterThanOrEqual(CONTRAST.onAccent);
		// The invocation crosses the gold sheen over the arches: gold text still reads where the sheen peaks.
		const v = vars(themeStyle({ template: 'cinematic', animations: 'full', theme: { colors: ivory } })!);
		const sheen = Number(v['--cin-door-sheen']);
		for (const shade of [gate.doorTop, gate.doorMid, gate.doorBottom]) {
			const lit = mix(shade, gate.gold2, sheen);
			for (const fg of [gate.gold2, gate.gold, gate.ink]) expect(exactContrast(fg, lit)).toBeGreaterThanOrEqual(CONTRAST.text);
		}
		expect(templateProblems('cinematic', ivory)).toEqual([]);
	});

	it('holds light themes to the exact minimums, not rounded ones', () => {
		// 4.4939:1 rounds to 4.50:1: refused on light Cinematic.
		const edge: ThemeColors = { background: '#ffffff', text: '#ec093d', accent: '#ec093d', surface: '#ffffff' };
		expect(exactContrast(edge.text, edge.background)).toBeLessThan(CONTRAST.text);
		expect(templateProblems('cinematic', edge).map((p) => p.field)).toEqual(['text']);
		expect(exactContrast('#ffffff', '#000000')).toBeCloseTo(21, 5);
		// Derived colours use exact ratios too: black text on violet passes rather than being told to darken.
		expect(templateProblems('cinematic', { background: '#af3bfd', text: '#000000', accent: '#000000' })).toEqual([]);
		// The RSVP error colour is derived on exact ratios as well.
		const cyan: ThemeColors = { background: '#58e8fc', text: '#b32218', accent: '#000000', surface: '#58e8fc' };
		const error = vars(themeStyle({ template: 'cinematic', animations: 'full', theme: { colors: cyan } })!)['--inv-error'];
		expect(exactContrast(error, cyan.background)).toBeGreaterThanOrEqual(CONTRAST.text);
	});

	it('dresses the public sample in ivory & plum', () => {
		const design = findSeedInvitation('sample-meera-weds-karthik')!.design;
		expect(design).toMatchObject({ template: 'cinematic', theme: { colors: ivory } });
		expect(designSchema.safeParse(design).success).toBe(true);
	});

	it('deepens a light accent until the gate reads on it', () => {
		// A marigold accent (4.2:1 with white): the door wood goes deeper than the accent itself.
		const marigold = { ...light, accent: '#c0602a' };
		const gate = cinematicGate(themeTokens(marigold))!;
		expect(contrast('#ffffff', gate.doorMid)).toBeGreaterThanOrEqual(7);
		expect(templateProblems('cinematic', marigold)).toEqual([]);
	});

	it('sets the page and gate variables only for light themes', () => {
		const v = vars(themeStyle({ template: 'cinematic', animations: 'full', theme: { colors: ivory } })!);
		expect(v['--cin-bar']).toBe(ivory.background);
		expect(v['--cin-hole']).toBe(ivory.background);
		expect(v['--cin-frame']).toBe(ivory.surface);
		expect(v['--cin-strip']).toBe(v['--cin-door-mid']);
		expect(v['--cin-gate-disc']).toBe(cinematicGate(themeTokens(ivory))!.disc);
		expect(cinematicGate(themeTokens(dark))).toBeUndefined();
		expect(themeStyle({ template: 'cinematic', animations: 'full', theme: { colors: dark } })).not.toMatch(/--cin-(gate|door|bar)/);
	});
});

describe('theme tokens', () => {
	it('keeps every derived text colour readable for any valid theme', () => {
		const pool = [...colours(7, 120)];
		let checked = 0;
		for (let i = 0; i + 2 < pool.length; i++) {
			for (const c of [
				{ background: pool[i], text: pool[i + 1], accent: pool[i + 2] },
				{ background: pool[i], text: '#111111', accent: pool[i + 1] },
				{ background: '#0b0b0b', text: pool[i], accent: pool[i + 2] },
				{ background: '#000000', text: '#ffffff', accent: pool[i], surface: pool[i + 1] },
				{ background: '#ffffff', text: '#767676', accent: pool[i] },
				{ background: '#000000', text: '#ffffff', accent: pool[i], surface: '#757575' }
			]) {
				if (contrastProblems(c).length) continue;
				checked++;
				const t = themeTokens(c);
				for (const ground of t.grounds) {
					for (const fg of [t.ink, t.muted, t.accentText, t.error]) expect(contrast(fg, ground)).toBeGreaterThanOrEqual(CONTRAST.text);
				}
				expect(t.grounds).toEqual(expect.arrayContaining([t.bg, t.surface, t.paper]));
				// Hover tints and the opaque language chips keep the text readable.
				expect(t.chip).toBe(t.bg);
				expect(contrast(t.onAccent, t.accent)).toBeGreaterThanOrEqual(CONTRAST.onAccent);
				expect(contrast(t.onAccentText, t.accentText)).toBeGreaterThanOrEqual(CONTRAST.onAccent);
				expect(contrast('#ffffff', t.silk)).toBeGreaterThanOrEqual(5.5);
				// What each template draws as small text, and text on accent fills.
				const style = (template: 'cinematic' | 'floral' | 'traditional' | 'minimal') =>
					vars(themeStyle({ template, animations: 'full', theme: { colors: c } })!);
				const pairs: [string, string][] = [];
				// Light Cinematic is validated on exact ratios, so its colours are checked on them too.
				const exactPairs: [string, string][] = [];
				for (const template of ['cinematic', 'floral', 'traditional', 'minimal'] as const) {
					const v = style(template);
					for (const g of t.grounds) pairs.push([v['--inv-accent'], g]);
					pairs.push([v['--inv-on-accent'], v['--inv-accent']]);
					if (template === 'cinematic') {
						if (templateProblems('cinematic', c).length) continue;
						const cin = t.dark ? pairs : exactPairs;
						for (const g of [...t.grounds, ...(t.dark ? CINEMATIC_PANELS : []), mix(t.surface, '#ffffff', 0.035)]) {
							cin.push([v['--cin-ink'], g], [v['--cin-muted'], g], [v['--cin-gold'], g], [v['--cin-gold-2'], g], [v['--inv-accent'], g]);
							if (!t.dark) exactPairs.push([v['--inv-error'], g]);
						}
						cin.push([v['--cin-on-gold'], v['--cin-gold']], [v['--cin-on-gold'], v['--cin-gold-2']]);
						// Light themes paint the doors from the accent: the gate's text and carving read on every shade.
						const gate = cinematicGate(t);
						if (gate) {
							for (const g of gate.grounds) {
								exactPairs.push([v['--cin-gate-ink'], g], [v['--cin-gate-gold'], g], [v['--cin-gate-gold-2'], g]);
							}
							exactPairs.push([v['--cin-gate-on-gold'], v['--cin-gate-gold']], [v['--cin-gate-on-gold'], v['--cin-gate-gold-2']]);
						} else {
							expect(Object.keys(v).filter((k) => /^--cin-(gate|door|bar|strip|hole|frame)/.test(k))).toEqual([]);
						}
					}
					if (template === 'floral') {
						for (const g of t.grounds) pairs.push([v['--fl-accent'], g]);
						pairs.push([v['--fl-on-accent'], v['--fl-accent']], [v['--fl-on-accent'], v['--fl-seal']], [v['--fl-on-accent'], v['--fl-seal-hi']]);
					}
					if (template === 'traditional') {
						for (const g of t.grounds) pairs.push([v['--tr-accent'], g], [v['--tr-gold-text'], g]);
						pairs.push([v['--tr-on-accent'], v['--tr-accent']]);
					}
				}
				for (const [fg, bg] of pairs) expect(contrast(fg, bg), `${fg} on ${bg}`).toBeGreaterThanOrEqual(CONTRAST.text);
				for (const [fg, bg] of exactPairs) expect(exactContrast(fg, bg), `${fg} on ${bg}`).toBeGreaterThanOrEqual(CONTRAST.text);
			}
		}
		expect(checked).toBeGreaterThan(20);
	}, 30_000); // thousands of contrast checks; slow CI runners need more than the default 5 s

	it('font stacks fall back to every Indian script', () => {
		const stack = fontStack('great-vibes');
		expect(stack.startsWith("'Great Vibes', ")).toBe(true);
		for (const s of ['Devanagari', 'Telugu', 'Tamil', 'Kannada', 'Malayalam', 'Gujarati', 'Bengali', 'Gurmukhi']) expect(stack).toContain(`Noto Serif ${s}`);
		expect(stack.endsWith(', cursive')).toBe(true);
	});
});

describe('theme shape', () => {
	it('accepts corners, ornaments and opening on their own', () => {
		expect(themeSchema.safeParse({ corners: 'round', ornaments: 'none', opening: 'none' }).success).toBe(true);
		expect(themeSchema.safeParse({ corners: 'bevel' }).success).toBe(false);
		expect(themeSchema.safeParse({ opening: 'doors' }).success).toBe(false);
	});

	it('sets card and button radii for a corner style', () => {
		const css = themeStyle({ template: 'minimal', animations: 'full', theme: { corners: 'sharp' } })!;
		expect(css).toContain('--inv-card-radius: 0');
		expect(css).toContain('--inv-button-radius: 0.125rem');
		expect(themeStyle({ template: 'minimal', animations: 'full', theme: { ornaments: 'none' } })).toBeUndefined();
	});
});

describe('theme style', () => {
	it('is empty without a theme and sets the template variables with one', () => {
		expect(themeStyle({ template: 'floral', animations: 'full' })).toBeUndefined();
		const css = themeStyle({ template: 'floral', animations: 'full', theme: { colors: light, fonts: { display: 'marcellus' } } })!;
		expect(css).toContain('--fl-bg: #f6f1e7');
		expect(css).toContain('--inv-ink: #2b2118');
		expect(css).toContain("--fl-display: 'Marcellus'");
		expect(css).not.toContain('--cin-');
		// Floral writes names in its script face; a chosen display font replaces that too.
		expect(vars(css)['--fl-script']).toBe(vars(css)['--fl-display']);
	});
});
