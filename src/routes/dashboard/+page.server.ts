import { fail, redirect } from '@sveltejs/kit';
import { z } from 'zod';
import { requireHost } from '#lib/server/guard.ts';
import { createInvitation, listInvitations } from '#lib/server/invitations.ts';
import { publishRequestsFor } from '#lib/server/publish-requests.ts';
import { listRsvpAnswersForOwner, summarize } from '#lib/server/rsvps.ts';
import { invitationContentSchema, OCCASIONS, type Region } from '#lib/invitation/schema.ts';
import { glance } from '#lib/invitation/glance.ts';
import { TEMPLATES } from '#lib/templates/registry.ts';
import type { Actions, PageServerLoad } from './$types';

const HEX = /^#[0-9a-f]{6}$/i;

export const load: PageServerLoad = async (event) => {
	const host = await requireHost(event);
	const rows = await listInvitations(host.db, host.id);
	const [requested, answers] = await Promise.all([
		publishRequestsFor(host.db, host.id, rows.map((r) => r.id)),
		listRsvpAnswersForOwner(host.db, host.id)
	]);
	const byInvitation = Map.groupBy(answers, (a) => a.invitationId);
	const now = new Date();
	return {
		invitations: rows.map((r) => {
			// Replies count against the functions guests answered: the published version when there is one.
			// Dates come from the draft (the host's plan). Content that no longer parses is skipped
			// rather than failing the whole list.
			const answered = invitationContentSchema.safeParse(r.publishedContent ?? r.content);
			const draft = invitationContentSchema.safeParse(r.content);
			const live = answered.success ? answered.data : draft.success ? draft.data : null;
			const rowsFor = byInvitation.get(r.id) ?? [];
			const replies = live ? summarize(live, rowsFor) : { replies: rowsFor.length, people: 0 };
			const g = draft.success ? glance(draft.data, now) : null;
			const template = TEMPLATES[r.design.template];
			// Colours for the monogram tile; only plain hex values reach the inline style.
			const colors = r.design.theme?.colors ?? template?.starter;
			const tile = colors && HEX.test(colors.background) && HEX.test(colors.text) ? { background: colors.background, text: colors.text } : null;
			return {
				id: r.id,
				title: r.title,
				slug: r.slug,
				published: !!r.publishedAt,
				publishRequested: requested.has(r.id),
				updatedAt: r.updatedAt.toISOString(),
				region: draft.success ? draft.data.region : live?.region ?? 'IN',
				cover: r.content?.cover?.src ?? null,
				template: template?.name ?? r.design.template,
				tile,
				date: g && { label: g.dateLabel, countdown: g.countdown, past: g.daysLeft < 0 },
				replies: { total: replies.replies, people: replies.people, counted: !!live, enabled: live?.rsvp.enabled !== false },
				monogram: r.title
					.split(/\s*&\s*/)
					.map((part) => part.trim().charAt(0).toUpperCase())
					.filter(Boolean)
					.join('&')
					.slice(0, 3)
			};
		})
	};
};

const createSchema = z.object({
	occasion: z.enum(OCCASIONS, { error: 'Choose an occasion' }).default('wedding'),
	partner1: z.string().trim().min(1, 'Enter a name').max(60),
	partner2: z.string().trim().max(60).default(''),
	date: z.iso.date({ error: 'Choose a date' })
});

function regionFromLocale(value: FormDataEntryValue | undefined): Region {
	if (typeof value !== 'string' || value.length > 64 || !/-US$/i.test(value)) return 'IN';
	try {
		return new Intl.Locale(value).region === 'US' ? 'US' : 'IN';
	} catch {
		return 'IN';
	}
}

export const actions: Actions = {
	create: async (event) => {
		const host = await requireHost(event);
		const form = Object.fromEntries(await event.request.formData());
		const parsed = createSchema.safeParse(form);
		if (!parsed.success) {
			return fail(400, { values: form, error: parsed.error.issues[0]?.message ?? 'Check the form' });
		}
		try {
			const row = await createInvitation(host.db, host.id, {
				...parsed.data,
				region: regionFromLocale(form.locale),
				timezone: typeof form.timezone === 'string' ? form.timezone : undefined
			});
			redirect(303, `/dashboard/${row.id}`);
		} catch (err) {
			if (!(err instanceof z.ZodError)) throw err;
			return fail(400, { values: form, error: err.issues[0]?.message ?? 'Check the date' });
		}
	}
};
