import type { Component } from 'svelte';
import type { TemplateId } from '#lib/invitation/schema.ts';
import type { TemplateProps } from './types';
import type { ThemeColors } from '#lib/invitation/theme.ts';
import Cinematic from './cinematic/Cinematic.svelte';
import Floral from './floral/Floral.svelte';
import Traditional from './traditional/Traditional.svelte';
import Minimal from './minimal/Minimal.svelte';

export interface TemplateInfo {
	id: TemplateId;
	name: string;
	tagline: string;
	palettes: { id: string; label: string }[];
	/** Starting colours when a host switches on custom colours (the template's first palette). */
	starter: ThemeColors;
	/** null while the template is still being built. */
	component: Component<TemplateProps> | null;
}

export const TEMPLATES: Record<TemplateId, TemplateInfo> = {
	cinematic: {
		id: 'cinematic',
		name: 'Cinematic',
		tagline: 'Carved doors open onto a film-like story, scene by scene.',
		palettes: [
			{ id: 'noir', label: 'Noir & gold' },
			{ id: 'maroon', label: 'Maroon & gold' },
			{ id: 'midnight', label: 'Midnight & champagne' }
		],
		starter: { background: '#0c0a09', text: '#f3e9d7', accent: '#c9a35f' },
		component: Cinematic
	},
	floral: {
		id: 'floral',
		name: 'Floral',
		tagline: 'Soft florals and an envelope that opens.',
		palettes: [
			{ id: 'blush', label: 'Blush & sage' },
			{ id: 'marigold', label: 'Marigold & ivory' },
			{ id: 'jasmine', label: 'Jasmine & emerald' }
		],
		starter: { background: '#fbf5f0', text: '#3b2a2a', accent: '#9c4552' },
		component: Floral
	},
	traditional: {
		id: 'traditional',
		name: 'Traditional',
		tagline: 'Temple motifs, kolam borders and a curtain reveal.',
		palettes: [
			{ id: 'kumkum', label: 'Kumkum & gold' },
			{ id: 'peacock', label: 'Peacock & gold' },
			{ id: 'mango', label: 'Mango leaf & marigold' }
		],
		starter: { background: '#fbf3e3', text: '#2e1810', accent: '#8b1d24' },
		component: Traditional
	},
	minimal: {
		id: 'minimal',
		name: 'Minimal',
		tagline: 'Quiet typography and plenty of white space.',
		palettes: [
			{ id: 'paper', label: 'Paper' },
			{ id: 'sand', label: 'Sand' },
			{ id: 'night', label: 'Night' }
		],
		starter: { background: '#fafaf7', text: '#151515', accent: '#151515' },
		component: Minimal
	}
};

/**
 * The palette an invitation shows: its saved palette when the template has one by that id,
 * otherwise the template's first palette (a palette saved for another template does not carry over).
 */
export function paletteOf(design: { template: TemplateId; palette?: string }): string | undefined {
	const palettes = TEMPLATES[design.template].palettes;
	return palettes.find((p) => p.id === design.palette)?.id ?? palettes[0]?.id;
}

export function templateComponent(id: TemplateId): Component<TemplateProps> {
	return TEMPLATES[id].component ?? (TEMPLATES.cinematic.component as Component<TemplateProps>);
}
