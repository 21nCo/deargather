import '@fontsource/playfair-display/400.css';
import '@fontsource/playfair-display/600.css';
import '@fontsource/marcellus/400.css';
import '@fontsource/great-vibes/400.css';
import '@fontsource/lora/400.css';
import '@fontsource/lora/600.css';
import '@fontsource/lora/400-italic.css';
import '@fontsource/cinzel/400.css';
import '@fontsource/cormorant-garamond/400.css';
import '@fontsource/cormorant-garamond/400-italic.css';
import '@fontsource/pinyon-script/400.css';
import '@fontsource/yatra-one/400.css';
import '@fontsource-variable/inter';
import '@fontsource/noto-serif-devanagari/400.css';
import '@fontsource/noto-serif-telugu/400.css';
import '@fontsource/noto-serif-tamil/400.css';
import '@fontsource/noto-serif-kannada/400.css';
import '@fontsource/noto-serif-malayalam/400.css';
import '@fontsource/noto-serif-gujarati/400.css';
import '@fontsource/noto-serif-bengali/400.css';
import '@fontsource/noto-serif-gurmukhi/400.css';
import './bengali-script.css';
import type { Design, TemplateId } from '#lib/invitation/schema.ts';
import { alpha, cinematicColors, cinematicGate, DOOR_SHEEN, fontStack, mix, reach, themeTokens, CONTRAST, type ThemeTokens } from '#lib/invitation/theme.ts';

/**
 * A theme as an inline `style` value for a template's root element: it sets the template's own
 * CSS variables (which beat its palette rules), plus the shared `--inv-*` ones its components use.
 * Only validated colours and curated font stacks reach this, never free text.
 */

type Vars = Record<string, string>;

function shared(t: ThemeTokens): Vars {
	return {
		'--inv-ink': t.ink,
		'--inv-muted': t.muted,
		'--inv-accent': t.accentText,
		'--inv-on-accent': t.onAccentText,
		'--inv-line': t.line,
		'--inv-chip-bg': t.chip,
		'--inv-menu-bg': t.paper,
		'--inv-hover': t.hover,
		'--inv-error': t.error
	};
}

/** Gold used for small labels in Traditional, kept readable on the theme's background. */
const goldText = (t: ThemeTokens) => reach('#9a6a10', t.ink, t.grounds, CONTRAST.text);

/**
 * Cinematic on a light theme: door and gate colours from the theme, and the page's photo fades,
 * film strip and bars in the theme's own light colours. Dark themes set none of these, so they keep
 * the template's dark brown doors and black bars exactly as before.
 */
function cinematicLight(t: ThemeTokens): Vars {
	const g = cinematicGate(t);
	if (!g) return {};
	return {
		'--cin-door-top': g.doorTop,
		'--cin-door-mid': g.doorMid,
		'--cin-door-bottom': g.doorBottom,
		'--cin-door-shadow': 'rgb(0 0 0 / 0.3)',
		'--cin-door-sheen': String(DOOR_SHEEN),
		'--cin-gate-bg': g.gateBg,
		'--cin-gate-disc': g.disc,
		'--cin-gate-ink': g.ink,
		'--cin-gate-gold': g.gold,
		'--cin-gate-gold-2': g.gold2,
		'--cin-gate-on-gold': g.onGold,
		'--cin-gate-edge': alpha(g.gold, 0.35),
		'--cin-bar': t.bg,
		'--cin-strip': g.doorMid,
		'--cin-hole': t.bg,
		'--cin-frame': t.surface
	};
}

const COLORS: Record<TemplateId, (t: ThemeTokens) => Vars> = {
	// Under a theme, accent fills are flat and use the text-safe accent: a gradient between two
	// colours can lose contrast part-way even when both ends pass.
	cinematic: (t) => {
		const c = cinematicColors(t);
		return {
			'--cin-bg': t.bg,
			'--cin-bg-2': t.surface,
			'--cin-ink': t.ink,
			'--cin-muted': c.muted,
			'--cin-gold': c.accentText,
			'--cin-gold-2': c.accentText,
			'--cin-on-gold': c.onAccentText,
			'--cin-line': t.line,
			'--inv-muted': c.muted,
			'--inv-accent': c.accentText,
			'--inv-on-accent': c.onAccentText,
			'--inv-error': c.error,
			...cinematicLight(t)
		};
	},
	floral: (t) => ({
		'--fl-bg': t.bg,
		'--fl-bg-2': t.surface,
		'--fl-paper': t.paper,
		'--fl-ink': t.ink,
		'--fl-muted': t.muted,
		'--fl-accent': t.accentText,
		'--fl-on-accent': t.onAccentText,
		'--fl-line': alpha(t.accent, 0.22),
		'--fl-petal': mix(t.accent, t.bg, 0.72),
		'--fl-petal-2': mix(t.accent, t.bg, 0.45),
		'--fl-petal-line': alpha(t.accent, 0.35),
		'--fl-heart': mix(t.accent, t.bg, 0.25),
		'--fl-heart-2': t.accent,
		'--fl-envelope': mix(t.bg, t.accent, 0.14),
		'--fl-envelope-2': mix(t.bg, t.accent, 0.18),
		'--fl-envelope-3': mix(t.bg, t.accent, 0.22),
		'--fl-seal': t.accentText,
		'--fl-seal-hi': t.accentText
	}),
	traditional: (t) => ({
		'--tr-bg': t.bg,
		'--tr-bg-2': t.surface,
		'--tr-paper': t.paper,
		'--tr-ink': t.ink,
		'--tr-muted': t.muted,
		'--tr-accent': t.accentText,
		'--tr-on-accent': t.onAccentText,
		'--tr-silk': t.silk,
		'--tr-silk-2': mix(t.silk, '#000000', 0.18),
		'--tr-deep': mix(t.silk, '#000000', 0.5),
		'--tr-on-silk': mix('#ffffff', t.silk, 0.06),
		'--tr-gold-text': goldText(t),
		'--tr-line': alpha(t.accent, 0.25)
	}),
	minimal: (t) => ({
		'--mn-bg': t.bg,
		'--mn-ink': t.ink,
		'--mn-muted': t.muted,
		'--mn-line': alpha(t.ink, 0.14),
		'--mn-tile': t.surface
	})
};

/** Corner radii for cards and buttons; templates fall back to their own without a theme. */
const CORNERS: Record<NonNullable<NonNullable<Design['theme']>['corners']>, Vars> = {
	sharp: { '--inv-card-radius': '0', '--inv-button-radius': '0.125rem' },
	soft: { '--inv-card-radius': '0.5rem', '--inv-button-radius': '0.5rem' },
	round: { '--inv-card-radius': '1.25rem', '--inv-button-radius': '999px' }
};

/** Font variables per template: display, body and (where the template has one) script. */
const FONT_VARS: Record<TemplateId, [display: string, body: string, script?: string]> = {
	cinematic: ['--cin-display', '--cin-body', '--cin-script'],
	floral: ['--fl-display', '--fl-body', '--fl-script'],
	traditional: ['--tr-display', '--tr-body'],
	minimal: ['--mn-display', '--mn-body']
};

export function themeStyle(design: Design): string | undefined {
	const theme = design.theme;
	if (!theme) return undefined;
	const vars: Vars = {};
	if (theme.colors) {
		const t = themeTokens(theme.colors);
		Object.assign(vars, shared(t), COLORS[design.template](t));
	}
	if (theme.corners) Object.assign(vars, CORNERS[theme.corners]);
	const [display, body, script] = FONT_VARS[design.template];
	if (theme.fonts?.display) {
		vars[display] = fontStack(theme.fonts.display);
		// Names in Cinematic and Floral use the template's script face: the chosen font replaces it too.
		if (script) vars[script] = fontStack(theme.fonts.display);
	}
	if (theme.fonts?.body) vars[body] = fontStack(theme.fonts.body);
	const css = Object.entries(vars)
		.map(([k, v]) => `${k}: ${v}`)
		.join('; ');
	return css || undefined;
}
