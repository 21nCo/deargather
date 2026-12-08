const PLACEMENTS = [
	/^openai-ads-[a-z]$/,
	/^landing-(home|indian-weddings)-(hero|cta|header)$/
];

/** Accept a short campaign label, never a URL, email address or raw query string. */
export function campaignFrom(value: unknown): string | undefined {
	if (typeof value !== 'string') return;
	return PLACEMENTS.some((placement) => placement.test(value)) ? value : undefined;
}

export function campaignQuery(from: string | undefined): string {
	return from ? `?from=${encodeURIComponent(from)}` : '';
}
