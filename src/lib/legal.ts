import { PUBLIC_LEGAL_PUBLISHED } from '$app/env/public';

/** The official operator enables this only after the legal release is verified. */
export const legalPublished = (): boolean => PUBLIC_LEGAL_PUBLISHED;

/** The day the current privacy notice and terms went live. */
export const LEGAL_EFFECTIVE_DATE = '15 December 2026';
