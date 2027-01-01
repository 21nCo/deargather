import type { Component } from 'svelte';
import type { Design } from '#lib/invitation/schema.ts';
import Kolam from './Kolam.svelte';
import Lamp from './Lamp.svelte';
import Toran from './Toran.svelte';

export type Ornament = Component<{ class?: string }>;

type OrnamentSlots = {
	curtainTop?: Ornament;
	curtainCenter?: Ornament;
	heroTop?: Ornament;
	heroBottom?: Ornament;
	welcome?: Ornament;
	bandTop?: Ornament;
	bandBottom?: Ornament;
	closing?: Ornament;
};

export const ornamentSets: Record<NonNullable<Design['ornamentSet']>, OrnamentSlots> = {
	temple: {
		curtainTop: Toran,
		curtainCenter: Lamp,
		heroTop: Toran,
		heroBottom: Kolam,
		welcome: Lamp,
		bandTop: Kolam,
		bandBottom: Kolam,
		closing: Toran
	},
	plain: {}
};
