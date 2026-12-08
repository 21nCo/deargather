import { env } from 'cloudflare:workers';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = () => ({
	legalPublished: (env as (typeof env & { LEGAL_PUBLISHED?: string }) | undefined)?.LEGAL_PUBLISHED === '1'
});
