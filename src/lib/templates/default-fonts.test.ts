import { expect, it } from 'vitest';
import cinematicSource from './cinematic/Cinematic.svelte?raw';
import floralSource from './floral/Floral.svelte?raw';
import minimalSource from './minimal/Minimal.svelte?raw';
import traditionalSource from './traditional/Traditional.svelte?raw';

it.each([
	{ name: 'Cinematic', source: cinematicSource, prefix: 'cin', primary: { display: 'Cinzel', body: 'Cormorant Garamond', script: 'Pinyon Script' } },
	{ name: 'Floral', source: floralSource, prefix: 'fl', primary: { display: 'Cormorant Garamond', body: 'Cormorant Garamond', script: 'Pinyon Script' } },
	{ name: 'Minimal', source: minimalSource, prefix: 'mn', primary: { display: 'Cormorant Garamond', body: 'Inter Variable' } },
	{ name: 'Traditional', source: traditionalSource, prefix: 'tr', primary: { display: 'Yatra One', body: 'Cormorant Garamond' } }
])('$name default font stacks include the bundled Bengali fallback', ({ source, prefix, primary }) => {
	for (const [slot, font] of Object.entries(primary)) {
		const declaration = source.match(new RegExp(`--${prefix}-${slot}: ([^;]+);`))?.[1];
		expect(declaration).toMatch(/^var\(--inv-bengali-first,\) /);
		const stack = declaration?.replace(/^var\(--inv-bengali-first,\) /, '').split(', ') ?? [];
		expect(stack[0]).toBe(`'${font}'`);
		expect(stack.slice(1, -1)).toContain("'Noto Serif Bengali Script'");
	}
});
