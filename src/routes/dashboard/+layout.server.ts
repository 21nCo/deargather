import { requireHost } from '#lib/server/guard.ts';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = async (event) => {
	const host = await requireHost(event);
	return { email: host.email };
};
