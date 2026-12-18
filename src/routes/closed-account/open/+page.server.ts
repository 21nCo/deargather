import { fail, redirect } from '@sveltejs/kit';
import { CLOSURE_COOKIE, verifyRetrievalToken } from '#lib/server/account-closure.ts';
import { FORM_PAGE_REFERRER_POLICY } from '#lib/server/csrf.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = (event) => {
	event.setHeaders({ 'cache-control': 'private, no-store', 'referrer-policy': FORM_PAGE_REFERRER_POLICY });
};

export const actions: Actions = {
	/** The emailed link carries its secret in the URL fragment; the page posts it here once. */
	default: async (event) => {
		const { db } = event.locals;
		if (!db) return fail(503, { error: 'This page is unavailable right now. Try again later.' });
		const token = String((await event.request.formData()).get('token') ?? '');
		const link = await verifyRetrievalToken(db, token);
		if (!link) return fail(400, { error: 'This link has expired or is not valid. Ask for a new one.' });
		event.cookies.set(CLOSURE_COOKIE, token, {
			path: '/closed-account',
			httpOnly: true,
			secure: event.url.protocol === 'https:',
			sameSite: 'lax',
			expires: link.expiresAt
		});
		redirect(303, '/closed-account');
	}
};
