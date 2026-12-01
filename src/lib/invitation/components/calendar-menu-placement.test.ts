import { expect, it } from 'vitest';
import { calendarMenuPlacement } from './calendar-menu-placement.ts';

const viewport = { width: 390, height: 844 };
const panel = { width: 240, height: 100 };

it('flips above a low trigger and stays clear of the right edge', () => {
	expect(calendarMenuPlacement({ left: 250, top: 748, bottom: 789 }, panel, viewport)).toEqual({
		left: 134,
		top: 642,
		above: true
	});
});

it('opens below a high trigger and stays clear of the left edge', () => {
	expect(calendarMenuPlacement({ left: 10, top: 26, bottom: 70 }, panel, viewport)).toEqual({
		left: 16,
		top: 76,
		above: false
	});
});
