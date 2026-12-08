import { error } from '@sveltejs/kit';
import { legalPublished } from '#lib/legal.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = () => {
	if (!legalPublished()) error(404, 'Not found');
};
