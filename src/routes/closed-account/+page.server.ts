import { fail } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import { z } from 'zod';
import { CLOSURE_COOKIE, createRetrievalLink, retrievableExports } from '#lib/server/account-closure.ts';
import { FORM_PAGE_REFERRER_POLICY } from '#lib/server/csrf.ts';
import { hit, ipBucket, limitKey, normalizeEmailKey } from '#lib/server/limits.ts';
import { sendClosedAccountEmail } from '#lib/server/mail.ts';
import type { Actions, PageServerLoad } from './$types';

/** Per IP and per address: a closed account's owner rarely needs more than a few links a day. */
const LINK_LIMITS = { ip: { limit: 10, windowSeconds: 3600 }, email: { limit: 3, windowSeconds: 3600 } };

export const load: PageServerLoad = async (event) => {
	event.setHeaders({ 'cache-control': 'private, no-store', 'referrer-policy': FORM_PAGE_REFERRER_POLICY });
	const { db } = event.locals;
	const exports = db ? await retrievableExports(db, event.cookies.get(CLOSURE_COOKIE)) : undefined;
	return {
		closed: event.url.searchParams.get('closed') === '1',
		exports: exports && {
			email: exports.email,
			linkExpiresAt: exports.linkExpiresAt.toISOString(),
			closures: exports.closures.map((c) => ({
				id: c.id,
				closedAt: c.closedAt.toISOString(),
				expiresAt: c.expiresAt.toISOString(),
				files: c.files
			}))
		}
	};
};

const requestSchema = z.object({ email: z.email({ error: 'Enter the email address of the closed account' }).max(320) });

export const actions: Actions = {
	request: async (event) => {
		const { db } = event.locals;
		if (!db || !env?.DB) return fail(503, { error: 'This page is unavailable right now. Try again later.' });
		const parsed = requestSchema.safeParse(Object.fromEntries(await event.request.formData()));
		if (!parsed.success) return fail(400, { error: parsed.error.issues[0]?.message ?? 'Enter an email address' });

		const ip = ipBucket(event.request.headers.get('cf-connecting-ip'));
		const email = normalizeEmailKey(parsed.data.email) ?? parsed.data.email.toLowerCase();
		const perIp = await hit(env.DB, await limitKey('closure-link-ip', ip), LINK_LIMITS.ip.limit, LINK_LIMITS.ip.windowSeconds);
		const perEmail = perIp.allowed
			? await hit(env.DB, await limitKey('closure-link', email), LINK_LIMITS.email.limit, LINK_LIMITS.email.windowSeconds)
			: perIp;
		if (!perEmail.allowed) return fail(429, { error: 'Too many requests. Try again in an hour.' });

		// The answer is the same whether or not the address has a closed account, and whether or not
		// the email could be sent (a failure is logged, never shown).
		try {
			const link = await createRetrievalLink(db, parsed.data.email);
			if (link) {
				await sendClosedAccountEmail(env, {
					to: link.email,
					link: `${env.PUBLIC_ORIGIN}/closed-account/open#${link.token}`,
					linkExpiresAt: link.expiresAt,
					exportExpiresAt: link.exportExpiresAt,
					closing: false
				});
			}
		} catch (error) {
			console.error('closed account: retrieval link request failed', error);
		}
		return { sent: true };
	}
};
