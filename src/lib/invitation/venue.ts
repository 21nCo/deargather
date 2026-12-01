// US states, the District of Columbia and US territories from USPS Publication 28, Appendix B.
// https://pe.usps.com/text/pub28/28apb.htm
const usStateCodes =
	'AK|AL|AR|AS|AZ|CA|CO|CT|DC|DE|FL|GA|GU|HI|IA|ID|IL|IN|KS|KY|LA|MA|MD|ME|MI|MN|MO|MP|MS|MT|' +
	'NC|ND|NE|NH|NJ|NM|NV|NY|OH|OK|OR|PA|PR|RI|SC|SD|TN|TX|UT|VA|VI|VT|WA|WI|WV|WY';
const addressSuffixes = [
	new RegExp(`^(?:${usStateCodes})(?: \\d{5}(?:-\\d{4})?)?$`),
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

// https://developers.google.com/maps/documentation/urls/get-started#constructing-valid-urls
const GOOGLE_MAPS_MAX_URL_LENGTH = 2048;

export function venueMapLinks(name: string, address: string) {
	const addressText = address.trim();
	const query = [name.trim(), addressText].filter(Boolean).join(', ');
	const google = new URL('https://www.google.com/maps/search/?api=1');
	google.searchParams.set('query', query);
	if (google.href.length > GOOGLE_MAPS_MAX_URL_LENGTH) google.searchParams.set('query', addressText);
	const apple = new URL('https://maps.apple.com/');
	apple.searchParams.set('q', query);
	return { google: google.href.length <= GOOGLE_MAPS_MAX_URL_LENGTH ? google.href : undefined, apple: apple.href };
}
