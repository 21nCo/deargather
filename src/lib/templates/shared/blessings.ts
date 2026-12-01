/** Keep a standalone separator with the word after it without changing saved text. */
export function formatBlessings(text: string): string {
	// Process the whole separator run so adjacent dots stay with the same word.
	return text.replace(/(^|\s)((?:·[\t\n\f\r\p{Zs}]+)+)/gu, (match, prefix: string, separators: string, offset: number) => {
		const following = text[offset + match.length];
		if (!following || /[\s·]/u.test(following)) return match;
		return prefix + separators.replace(/[\t\n\f\r\p{Zs}]+/gu, (gap) => gap.match(/[\u00a0\u2007\u202f]/gu)?.join('') ?? '\u00a0');
	});
}
