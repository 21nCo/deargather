import { PUBLIC_LEGAL_PUBLISHED } from '$app/env/public';

/** The official operator enables this only after the legal release is verified. */
export const legalPublished = (): boolean => PUBLIC_LEGAL_PUBLISHED;
