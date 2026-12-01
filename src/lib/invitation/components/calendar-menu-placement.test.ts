import { expect, it } from 'vitest';
import { calendarMenuPlacement } from './calendar-menu-placement.ts';

const viewport = { width: 390, height: 844 };
const panel = { width: 240, height: 100 };

it('flips above a low trigger and stays clear of the right edge', () => {
	expect(calendarMenuPlacement({ left: 250, top: 748, bottom: 789 }, panel, viewport)).toEqual({
		left: 134,
		top: 642,
		maxHeight: 726,
		above: true
	});
});

it('opens below a high trigger and stays clear of the left edge', () => {
	expect(calendarMenuPlacement({ left: 10, top: 26, bottom: 70 }, panel, viewport)).toEqual({
		left: 16,
		top: 76,
		maxHeight: 752,
		above: false
	});
});

it('caps the panel height without covering the trigger if neither side fits', () => {
	expect(calendarMenuPlacement({ left: 100, top: 90, bottom: 130 }, panel, { ...viewport, height: 220 })).toEqual({
		left: 100,
		top: 136,
		maxHeight: 68,
		above: false
	});
});

it('opens inside the currently visible part of a zoomed page', () => {
	expect(calendarMenuPlacement(
		{ left: 80, top: 711, bottom: 749 },
		{ width: 208, height: 100 },
		{ left: 45, top: 675, width: 240, height: 169 }
	)).toEqual({ left: 61, top: 755, maxHeight: 73, above: false });
});
