const addressSuffixes = [
	/^[A-Z]{2}( \d{5}(-\d{4})?)?$/,
	/^(?:\d{5}(?:-?\d{4})?|\d{6})$/,
	/^(?:US|USA|United States|United States of America|India)$/i
];

/** Prefer the host's city. Otherwise use the final address part before known postal suffixes. */
export function venueCity(city: string, address: string): string {
	const preferred = city.trim();
	if (preferred) return preferred;
	const parts = address.split(',').map((value) => value.trim());
	const part = parts.findLast((value) => !addressSuffixes.some((suffix) => suffix.test(value)));
	return part?.replace(/(?:\s*-\s*|\s+)\d{6}$/, '') ?? '';
}

export function venueMapLinks(name: string, address: string) {
	const query = [name.trim(), address.trim()].filter(Boolean).join(', ');
	const google = new URL('https://www.google.com/maps/search/?api=1');
	google.searchParams.set('query', query);
	const apple = new URL('https://maps.apple.com/');
	apple.searchParams.set('q', query);
	return { google: google.href, apple: apple.href };
}
