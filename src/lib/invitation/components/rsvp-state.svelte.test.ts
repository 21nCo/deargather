import { describe, expect, it } from 'vitest';

// Rsvp.svelte keeps answers in a $state object keyed by function id. Ids are user-chosen and may
// name an Object.prototype key, which a state proxy won't accept by plain assignment.
describe('RSVP answers in $state', () => {
	it('keeps an answer for an event id like "constructor" when the map is replaced', () => {
		let counts = $state<Record<string, number | undefined>>({});
		// The form reads the answer before the guest picks one.
		expect(Object.hasOwn(counts, 'constructor')).toBe(false);
		counts = { ...counts, ['constructor']: 2 };
		expect(Object.hasOwn(counts, 'constructor')).toBe(true);
		expect(counts['constructor']).toBe(2);
	});
});
