/** Keep a standalone separator with the word after it without changing saved text. */
export function formatBlessings(text: string): string {
	// Match collapsible whitespace and breakable Unicode spaces, leaving existing word joins and line separators intact.
	return text.replace(/·(?:[\t\n\f\r ]|(?![\u00a0\u2007\u202f])\p{Zs})+(?=\S)/gu, (match, offset: number) =>
		offset === 0 || /\s/u.test(text[offset - 1]) ? '·\u00a0' : match
	);
}
