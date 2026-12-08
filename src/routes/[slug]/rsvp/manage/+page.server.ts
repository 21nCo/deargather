import { error, fail } from '@sveltejs/kit';
import { getPublishedBySlug, NOINDEX } from '#lib/server/invitations.ts';
import { guestLanguage } from '#lib/invitation/i18n.ts';
import { deleteOwnRsvp, ownRsvp, rsvpCookieName } from '#lib/server/rsvps.ts';
import { hasValidSlugFormat } from '#lib/server/slugs.ts';
import type { Actions, PageServerLoad } from './$types';

async function invitation(locals: App.Locals, slug: string) {
	if (!locals.db) error(503, 'Storage is unavailable');
	const published = hasValidSlugFormat(slug) ? await getPublishedBySlug(locals.db, slug) : undefined;
	if (!published?.id) error(404, 'Invitation not found');
	return { db: locals.db, id: published.id, content: published.content };
}

export const load: PageServerLoad = async ({ params, locals, cookies, setHeaders, url }) => {
	setHeaders({ 'cache-control': 'private, no-store', 'x-robots-tag': NOINDEX });
	const { db, id, content } = await invitation(locals, params.slug);
	return {
		slug: params.slug,
		lang: guestLanguage(content.languages, url.searchParams.get('lang'), []),
		contacts: content.contacts,
		hasReply: !!(await ownRsvp(db, id, cookies.get(rsvpCookieName(id))))
	};
};

export const actions: Actions = {
	default: async ({ request, params, locals, cookies }) => {
		const form = await request.formData();
		if (form.get('confirm') !== 'remove') return fail(400, { changed: false });
		const { db, id } = await invitation(locals, params.slug);
		const cookie = rsvpCookieName(id);
		if (!(await deleteOwnRsvp(db, id, cookies.get(cookie)))) return fail(409, { changed: true });
		cookies.delete(cookie, { path: '/', httpOnly: true, secure: true, sameSite: 'lax' });
		return { removed: true };
	}
};
