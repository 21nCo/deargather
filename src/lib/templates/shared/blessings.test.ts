import { expect, it } from 'vitest';
import { formatBlessings } from './blessings.ts';

it.each([
	['Raghava · Kamala · Rani', 'Raghava ·\u00a0Kamala ·\u00a0Rani'],
	['కమల ·\u2009నరసింహ', 'కమల ·\u00a0నరసింహ'],
	['Kamala ·\u00a0Rani', 'Kamala ·\u00a0Rani'],
	['Kamala ·\u202fRani', 'Kamala ·\u202fRani'],
	['Kamala ·\u2028Rani', 'Kamala ·\u2028Rani'],
	['Kamala ·\u00a0 Rani', 'Kamala ·\u00a0Rani'],
	['Kamala · \u202fRani', 'Kamala ·\u202fRani'],
	['Kamala · · Rani', 'Kamala ·\u00a0·\u00a0Rani'],
	['Kamala · · —', 'Kamala · · —'],
	['Kamala · “Rani”', 'Kamala ·\u00a0“Rani”'],
	['Kamala · · ·  ', 'Kamala · · ·  '],
	['Kamala ·' + ' '.repeat(100), 'Kamala ·' + ' '.repeat(100)],
	['col·lecció and A·B', 'col·lecció and A·B'],
	['Raghava ·\nKamala ·', 'Raghava ·\u00a0Kamala ·']
])('formats blessings text %j', (input, expected) => {
	expect(formatBlessings(input)).toBe(expected);
});
