const PLACEMENT = /^[a-z0-9]+(?:-[a-z0-9]+)+$/;

/** Accept a short campaign label, never a URL, email address or raw query string. */
export function campaignFrom(value: unknown): string | undefined {
	if (typeof value !== 'string' || value.length > 48) return;
	return PLACEMENT.test(value) ? value : undefined;
}

export function campaignQuery(from: string | undefined): string {
	return from ? `?from=${encodeURIComponent(from)}` : '';
}
