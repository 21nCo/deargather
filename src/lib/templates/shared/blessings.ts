/** Keep a standalone separator with the word after it without changing saved text. */
export function formatBlessings(text: string): string {
	return text.replace(/(^|[\t\p{Zs}])·\s+(?=\S)/gmu, '$1·\u00a0');
}
