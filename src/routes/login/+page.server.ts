import { redirect } from '@sveltejs/kit';
import { safeNext } from '#lib/server/auth.ts';
import { campaignFrom } from '#lib/attribution.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url }) => {
	const next = safeNext(url.searchParams.get('next'), '/dashboard');
	if (await locals.getSession()) redirect(303, next);
	return { next, from: campaignFrom(url.searchParams.get('from')), available: !!locals.auth };
};
