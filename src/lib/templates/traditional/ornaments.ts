import type { Component } from 'svelte';
import type { Design } from '#lib/invitation/schema.ts';

type Ornament = Component<{ class?: string }>;

export type CurtainOrnaments = { top?: Ornament; center?: Ornament };

export type OrnamentSlots = {
	curtain?: CurtainOrnaments;
	heroTop?: Ornament;
	heroBottom?: Ornament;
	welcome?: Ornament;
	bandTop?: Ornament;
	bandBottom?: Ornament;
	closing?: Ornament;
};

export function traditionalOrnaments(design: Design, temple: OrnamentSlots): OrnamentSlots {
	if (design.ornamentSet === 'plain') return {};
	// The legacy curtain ignored the decoration level when no set was stored.
	if (design.ornamentSet === 'temple' && design.theme?.ornaments === 'none') {
		return { ...temple, curtain: undefined };
	}
	return temple;
}
