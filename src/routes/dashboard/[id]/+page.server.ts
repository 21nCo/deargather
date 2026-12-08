import { error, fail, redirect } from '@sveltejs/kit';
import { requireHost } from '#lib/server/guard.ts';
import { deleteInvitationMedia } from '#lib/server/media.ts';
import { env, waitUntil } from 'cloudflare:workers';
import { capturePublish, projectKey } from '#lib/server/analytics.ts';
import {
	changeSlug,
	deleteInvitation,
	getPublishedBySlug,
	getOwnedInvitation,
	hasUnpublishedChanges,
	publishInvitation,
	unpublishInvitation
} from '#lib/server/invitations.ts';
import { TEMPLATES } from '#lib/templates/registry.ts';
import { ogVersion } from '#lib/server/og.ts';
import { shareMessage } from '#lib/invitation/share.ts';
import { listRsvps, summarize } from '#lib/server/rsvps.ts';
import { invitationContentSchema } from '#lib/invitation/schema.ts';
import { glance } from '#lib/invitation/glance.ts';
import { clearPublishRequest, getPublishRequest } from '#lib/server/publish-requests.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	const host = await requireHost(event);
	const row = await getOwnedInvitation(host.db, event.params.id, host.id);
	if (!row) error(404, 'Invitation not found');
	const publicUrl = new URL(`/${row.slug}`, event.url.origin).href;
	// What guests see now: the share message and preview image come from the published version.
	const published = row.publishedAt ? await getPublishedBySlug(host.db, row.slug) : undefined;
	// Replies count against the functions guests answered: the published version when there is one.
	// Content that no longer parses is skipped rather than failing the page.
	const answered = invitationContentSchema.safeParse(row.publishedContent ?? row.content);
	const draft = invitationContentSchema.safeParse(row.content);
	const live = answered.success ? answered.data : draft.success ? draft.data : null;
	const rsvpRows = await listRsvps(host.db, row.id, host.id);
	const replies = live ? summarize(live, rsvpRows) : { replies: rsvpRows.length, coming: 0, people: 0, declined: 0 };
	/** False when neither version parses: only the number of replies is known. */
	const counted = !!live;
	return {
		invitation: {
			id: row.id,
			title: row.title,
			region: draft.success ? draft.data.region : live?.region ?? 'IN',
			slug: row.slug,
			template: TEMPLATES[row.design.template]?.name ?? row.design.template,
			publishedAt: row.publishedAt?.toISOString() ?? null,
			updatedAt: row.updatedAt.toISOString(),
			/** Exact draft version this page shows; publishing checks it. */
			version: row.updatedAt.getTime(),
			hasUnpublishedChanges: hasUnpublishedChanges(row)
		},
		publicUrl,
		origin: event.url.origin,
		glance: draft.success ? glance(draft.data) : null,
		/** Whether guests can reply, from the version they see. */
		rsvpEnabled: live?.rsvp.enabled !== false,
		replyRegionNotice: draft.success && (published ? published.content.region !== draft.data.region : rsvpRows.length > 0),
		replies: { total: replies.replies, coming: replies.coming, people: replies.people, declined: replies.declined, counted },
		publishRequest: await getPublishRequest(host.db, row.id).then((r) =>
			r
				? {
						agentName: r.agentName,
						note: r.note,
						createdAt: r.createdAt.toISOString(),
						// The draft changed after the agent asked (by the host or the agent).
						draftChanged: row.updatedAt.getTime() > r.draftVersion.getTime()
					}
				: null
		),
		share: published
			? {
					title: published.title,
					region: published.content.region,
					message: shareMessage(published.content, publicUrl),
					image: `/${row.slug}/og.png?v=${ogVersion(published.content, published.design)}`
				}
			: null
	};
};

export const actions: Actions = {
	publish: async (event) => {
		const host = await requireHost(event);
		const form = await event.request.formData();
		const version = Number(form.get('version'));
		if (!Number.isFinite(version)) return fail(400, { error: 'Reload the page and try again.' });
		if (!(await publishInvitation(host.db, event.params.id, host.id, new Date(version)))) {
			if (!(await getOwnedInvitation(host.db, event.params.id, host.id))) return fail(404, { error: 'Not found' });
			return fail(409, { error: 'The draft changed since you opened this page. Check the preview again, then publish.' });
		}
		const key = env && projectKey(env, event.url);
		if (key) waitUntil(capturePublish(key, host.db, host.id, event.params.id).catch(() => undefined));
		// Publishing answers any agent's request to publish.
		await clearPublishRequest(host.db, event.params.id, new Date(version));
		return { published: true };
	},
	unpublish: async (event) => {
		const host = await requireHost(event);
		if (!(await unpublishInvitation(host.db, event.params.id, host.id))) return fail(404, { error: 'Not found' });
		return { unpublished: true };
	},
	slug: async (event) => {
		const host = await requireHost(event);
		const form = await event.request.formData();
		// Accept a bare slug, "/slug" or a pasted full link.
		const raw = String(form.get('slug') ?? '').trim().toLowerCase();
		const slug = raw.replace(/^https?:\/\/[^/]+/, '').replace(/^\/+|\/+$/g, '');
		const result = await changeSlug(host.db, event.params.id, host.id, slug);
		const fail400 = (error: string) => fail(400, { error, action: 'slug' as const, slug });
		switch (result) {
			case 'ok':
			case 'unchanged':
				return { slugChanged: result === 'ok' };
			case 'invalid':
				return fail400('Use 3–64 lowercase letters, numbers and single hyphens, starting and ending with a letter or number.');
			case 'reserved':
				return fail400('That link is reserved by DearGather. Try another.');
			case 'taken':
				return fail400('That link is taken. Try another.');
			case 'not_found':
				return fail(404, { error: 'Not found', action: 'slug' as const, slug });
		}
	},
	dismissRequest: async (event) => {
		const host = await requireHost(event);
		if (!(await getOwnedInvitation(host.db, event.params.id, host.id))) return fail(404, { error: 'Not found' });
		await clearPublishRequest(host.db, event.params.id);
		return { dismissed: true };
	},
	delete: async (event) => {
		const host = await requireHost(event);
		const form = await event.request.formData();
		if (form.get('confirm') !== 'delete') return fail(400, { error: 'Type delete to confirm', action: 'delete' as const });
		if (!(await deleteInvitation(host.db, event.params.id, host.id))) return fail(404, { error: 'Not found', action: 'delete' as const });
		// The invitation is gone; remove its photos and music too.
		await deleteInvitationMedia(env.MEDIA, env.DB, event.params.id).catch((e) => console.error('media cleanup failed', e));
		redirect(303, '/dashboard');
	}
};
