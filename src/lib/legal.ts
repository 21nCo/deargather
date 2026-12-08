import { env } from '$env/dynamic/public';

/** The official operator enables this only after the legal release is verified. */
export const legalPublished = (): boolean => env.PUBLIC_LEGAL_PUBLISHED === '1';
