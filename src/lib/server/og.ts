/**
 * Link-preview images (Open Graph, 1200×630 PNG) for published invitations: the couple's
 * names, the date and the city, in the invitation's template colours and fonts.
 *
 * The card is a plain satori element tree (no JSX). Satori cannot shape Indic scripts, so the
 * card uses each text's English version and leaves out any text that only exists in another script.
 *
 * Host-written text goes only into text children (satori escapes those and draws them as glyph
 * paths). Never put it into a style value: satori 0.32 (pinned by @cf-wasm/satori; 0.33+ needs
 * harfbuzzjs, which doesn't load in workerd) doesn't escape attributes (GHSA-wx4j-mvgx-mqwp).
 */
import type { Design, InvitationContent, TemplateId } from '../invitation/schema.ts';
import { locale, OCCASION_LABELS, occasionHeading, tx } from '../invitation/i18n.ts';
import { formatEventDate, mainEvent } from '../invitation/time.ts';
import { paletteOf } from '../templates/registry.ts';
import { mix, themeTokens } from '../invitation/theme.ts';
import { venueCity } from '../invitation/venue.ts';

export const OG_WIDTH = 1200;
export const OG_HEIGHT = 630;

/** Bump when the card's layout, colours or fonts change, so cached images get a new URL. */
const CARD_DESIGN = 1;

export type OgFont = 'cinzel' | 'cormorant' | 'cormorant-italic' | 'pinyon' | 'yatra';

interface Colors {
	bg: string;
	bg2: string;
	ink: string;
	muted: string;
	accent: string;
	names: string;
	frame: string;
	/** Traditional: the silk band around the card. */
	band?: string;
}

const COLORS: Record<TemplateId, Record<string, Colors>> = {
	cinematic: {
		noir: { bg: '#0c0a09', bg2: '#1d1610', ink: '#f3e9d7', muted: '#b9a88d', accent: '#c9a35f', names: '#f0d9a4', frame: '#5c4a2c' },
		maroon: { bg: '#140607', bg2: '#2e0f12', ink: '#f3e9d7', muted: '#c4a993', accent: '#d0a457', names: '#f0d9a4', frame: '#5e3a22' },
		midnight: { bg: '#070b14', bg2: '#13203a', ink: '#f3e9d7', muted: '#b3ab98', accent: '#c8b07a', names: '#ece0bf', frame: '#4a4632' }
	},
	floral: {
		blush: { bg: '#fbf5f0', bg2: '#f5e9e2', ink: '#3b2a2a', muted: '#735e5a', accent: '#9c4552', names: '#9c4552', frame: '#e7a9ad' },
		marigold: { bg: '#fdf7e8', bg2: '#f8ebcb', ink: '#3a2414', muted: '#7a5f45', accent: '#a8430f', names: '#a8430f', frame: '#ef8a23' },
		jasmine: { bg: '#f4f6f1', bg2: '#e6ece3', ink: '#1f2d26', muted: '#5a6b61', accent: '#2c6449', names: '#2c6449', frame: '#6f9c7d' }
	},
	traditional: {
		kumkum: { bg: '#fbf3e3', bg2: '#f4e6cb', ink: '#2e1810', muted: '#6f5443', accent: '#7a520c', names: '#7d1a1d', frame: '#c39032', band: '#8b1d24' },
		peacock: { bg: '#f6f2e7', bg2: '#e9e3d0', ink: '#132629', muted: '#4d6064', accent: '#7a520c', names: '#0d5160', frame: '#c39032', band: '#0f5566' },
		mango: { bg: '#fbf6e3', bg2: '#f3e9c4', ink: '#1f2a14', muted: '#57603f', accent: '#7a520c', names: '#2f5a20', frame: '#c39032', band: '#3b6b2a' }
	},
	minimal: {
		paper: { bg: '#fafaf7', bg2: '#fafaf7', ink: '#151515', muted: '#6b6b66', accent: '#151515', names: '#151515', frame: '#d6d6d2' },
		sand: { bg: '#f3eee6', bg2: '#f3eee6', ink: '#2a2420', muted: '#74685d', accent: '#2a2420', names: '#2a2420', frame: '#d3cbbf' },
		night: { bg: '#111213', bg2: '#111213', ink: '#ecebe6', muted: '#9a9993', accent: '#ecebe6', names: '#ecebe6', frame: '#3a3b3c' }
	}
};

/** The card's colours from the design's theme, if it has one (the card keeps the template's fonts). */
function themedColors(design: Design): Colors | undefined {
	if (!design.theme?.colors) return undefined;
	const t = themeTokens(design.theme.colors);
	return {
		bg: t.bg,
		bg2: t.surface,
		ink: t.ink,
		muted: t.muted,
		accent: t.accentText,
		names: design.template === 'minimal' ? t.ink : t.accentText,
		frame: mix(t.accent, t.bg, 0.45),
		band: design.template === 'traditional' ? t.silk : undefined
	};
}

/** Fonts per template: [label, names, details]. */
const TYPE: Record<TemplateId, { label: OgFont; names: OgFont; details: OgFont; namesSize: number; upperLabel: boolean }> = {
	cinematic: { label: 'cinzel', names: 'cinzel', details: 'cormorant', namesSize: 92, upperLabel: true },
	floral: { label: 'cormorant-italic', names: 'pinyon', details: 'cormorant', namesSize: 120, upperLabel: false },
	traditional: { label: 'cinzel', names: 'yatra', details: 'cormorant', namesSize: 100, upperLabel: true },
	minimal: { label: 'cormorant', names: 'cormorant', details: 'cormorant', namesSize: 108, upperLabel: true }
};

/** Latin script (with accents) and common punctuation: what the card's fonts can draw. */
const DRAWABLE = /^[\p{Script=Latin}\p{Script=Common}\p{Mark}]*$/u;

const drawable = (s: string) => (DRAWABLE.test(s) ? s.trim() : '');
const en = (value: Parameters<typeof tx>[0], c: InvitationContent) => drawable(tx(value, 'en', c.languages.default));

export interface OgText {
	label: string;
	names: string;
	date: string;
	place: string;
}

/** The words on the card, all in English (or left out when they only exist in another script). */
export function ogText(c: InvitationContent): OgText {
	const name1 = en(c.hosts.partner1.name, c);
	const name2 = c.hosts.partner2 ? en(c.hosts.partner2.name, c) : '';
	const names = [name1, name2].filter(Boolean).join(' & ');
	const main = mainEvent(c);
	const venue = main?.venueId ? c.venues.find((v) => v.id === main.venueId) : undefined;
	const place = venue ? venueCity(en(venue.city, c), en(venue.address, c)) : '';
	const label = !names && c.occasion !== 'wedding' && c.occasion !== 'celebration'
		? `${OCCASION_LABELS[c.occasion]} invitation`
		: occasionHeading(c.occasion, 'en');
	return {
		label,
		names: names || "You're invited",
		date: main ? formatEventDate(main, c.timezone, locale('en', c.region)) : '',
		place
	};
}

/** A satori element (the same shape as React's, without JSX). */
export interface OgNode {
	type: string;
	key: null;
	props: { style?: Record<string, unknown>; children?: OgNode | string | (OgNode | string)[] };
}

const el = (style: Record<string, unknown>, children?: OgNode['props']['children']): OgNode => ({
	type: 'div',
	key: null,
	props: { style: { display: 'flex', ...style }, children }
});

/** Font size that fits `text` on about two lines of the card. */
export function namesSize(text: string, base: number): number {
	const fits = Math.floor((1900 / Math.max(text.length, 1)) * (base / 100));
	return Math.max(52, Math.min(base, fits));
}

const FAMILY: Record<OgFont, { family: string; style: 'normal' | 'italic' }> = {
	cinzel: { family: 'Cinzel', style: 'normal' },
	cormorant: { family: 'Cormorant', style: 'normal' },
	'cormorant-italic': { family: 'Cormorant', style: 'italic' },
	pinyon: { family: 'Pinyon Script', style: 'normal' },
	yatra: { family: 'Yatra One', style: 'normal' }
};

const font = (f: OgFont) => ({ fontFamily: FAMILY[f].family, fontStyle: FAMILY[f].style });

export interface OgCard {
	node: OgNode;
	fonts: OgFont[];
}

/** The element tree and fonts for one invitation's card. */
export function ogCard(content: InvitationContent, design: Design): OgCard {
	const template = design.template;
	const palettes = COLORS[template];
	const k = themedColors(design) ?? palettes[paletteOf(design) ?? ''] ?? Object.values(palettes)[0];
	const type = TYPE[template];
	const text = ogText(content);

	const diamond = el({ width: 12, height: 12, flexShrink: 0, backgroundColor: k.accent, transform: 'rotate(45deg)' });
	const rule = el({ width: 90, height: 0, flexShrink: 0, borderTop: `2px solid ${k.accent}` });
	const divider = el({ alignItems: 'center', gap: 18, margin: '26px 0 22px' }, [rule, diamond, rule]);

	const details = [text.date, text.place].filter(Boolean);

	const content_ = el(
		{
			flexDirection: 'column',
			alignItems: 'center',
			justifyContent: 'center',
			textAlign: 'center',
			width: '100%',
			height: '100%',
			padding: '0 90px',
			color: k.ink
		},
		[
			el(
				{
					...font(type.label),
					fontSize: type.upperLabel ? 24 : 34,
					letterSpacing: type.upperLabel ? 5 : 0.5,
					textTransform: type.upperLabel ? 'uppercase' : 'none',
					color: k.accent,
					marginBottom: 22
				},
				text.label
			),
			el(
				{
					...font(type.names),
					fontSize: namesSize(text.names, type.namesSize),
					lineHeight: 1.15,
					color: k.names,
					justifyContent: 'center',
					textTransform: template === 'cinematic' ? 'uppercase' : 'none',
					letterSpacing: template === 'cinematic' ? 3 : 0
				},
				text.names
			),
			divider,
			...details.map((d, i) =>
				el({ ...font(type.details), fontSize: i === 0 ? 38 : 30, color: i === 0 ? k.ink : k.muted, marginTop: i ? 6 : 0 }, d)
			)
		]
	);

	const frame = el({
		position: 'absolute',
		top: 30,
		left: 30,
		right: 30,
		bottom: 30,
		border: `2px solid ${k.frame}`,
		borderRadius: template === 'floral' ? 28 : 0
	});
	const innerFrame = el({
		position: 'absolute',
		top: 42,
		left: 42,
		right: 42,
		bottom: 42,
		border: `1px solid ${k.frame}`,
		borderRadius: template === 'floral' ? 20 : 0,
		opacity: 0.7
	});

	const layers: OgNode[] = [];
	if (k.band) layers.push(el({ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, border: `18px solid ${k.band}` }));
	if (template !== 'minimal') layers.push(frame);
	if (template === 'traditional' || template === 'cinematic') layers.push(innerFrame);
	if (template === 'minimal') layers.push(el({ position: 'absolute', top: 40, left: 40, right: 40, bottom: 40, border: `1px solid ${k.frame}` }));

	const node = el(
		{
			position: 'relative',
			width: OG_WIDTH,
			height: OG_HEIGHT,
			backgroundColor: k.bg,
			backgroundImage:
				template === 'cinematic'
					? `radial-gradient(circle at 50% 45%, ${k.bg2}, ${k.bg} 70%)`
					: `linear-gradient(180deg, ${k.bg}, ${k.bg2})`
		},
		[...layers, content_]
	);

	const fonts = [...new Set<OgFont>([type.label, type.names, type.details])];
	return { node, fonts };
}

/**
 * A short, stable fingerprint of what the card shows. It goes in the image URL (`?v=`), so
 * apps that cache link previews fetch a new image after the host publishes a change.
 */
export function ogVersion(content: InvitationContent, design: Design): string {
	const t = ogText(content);
	// Theme colours only join the fingerprint when set, so cards without a theme keep their URLs.
	const parts: unknown[] = [CARD_DESIGN, t, design.template, paletteOf(design)];
	if (design.theme?.colors) parts.push(design.theme.colors);
	const input = JSON.stringify(parts);
	let h = 0x811c9dc5;
	for (let i = 0; i < input.length; i++) {
		h ^= input.charCodeAt(i);
		h = Math.imul(h, 0x01000193);
	}
	return (h >>> 0).toString(36);
}
