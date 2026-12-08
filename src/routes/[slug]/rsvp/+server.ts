import { error, json, type Cookies, type RequestHandler } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import { findSeedInvitation, legacySampleSlug } from '#lib/server/seed.ts';
import { getPublishedBySlug } from '#lib/server/invitations.ts';
import { hasValidSlugFormat } from '#lib/server/slugs.ts';
import { hit, ipBucket, limitKey } from '#lib/server/limits.ts';
import { turnstileSecret, verifyTurnstile } from '#lib/server/turnstile.ts';
import {
	alternateLocalPhone,
	ownRsvp,
	rsvpBodySchema,
	rsvpCookieName,
	rsvpOpen,
	rsvpRevision,
	saveRsvp,
	validateRsvp
} from '#lib/server/rsvps.ts';
import type { RsvpRow } from '#lib/server/db/app-schema.ts';

/** Replies per network per invitation per hour. Generous: guests on one Wi-Fi or mobile carrier share an IP. */
const PER_IP_PER_HOUR = 60;

const noStore = { 'cache-control': 'private, no-store' };
const fail = (status: number, code: string) => json({ ok: false, error: code }, { status, headers: noStore });

/** What a guest sees of their own reply (the phone number is theirs, so it's shown in full). */
const view = (r: RsvpRow) => ({ name: r.name, phone: r.phone, events: r.events, meal: r.meal, message: r.message, revision: rsvpRevision(r) });

async function load(slug: string, locals: App.Locals) {
	if (!hasValidSlugFormat(slug)) error(404, 'Not found');
	const published = locals.db ? await getPublishedBySlug(locals.db, slug) : undefined;
	if (published?.id) return { id: published.id, content: published.content };
	// A sample, also at its earlier slug (a page opened before the rename still posts there).
	const sample = findSeedInvitation(legacySampleSlug(slug) ?? slug);
	if (sample) return { id: undefined, content: sample.content };
	error(404, 'Not found');
}

function setCookie(cookies: Cookies, invitationId: string, value: string) {
	cookies.set(rsvpCookieName(invitationId), value, {
		path: '/',
		httpOnly: true,
		secure: true,
		sameSite: 'lax',
		maxAge: 60 * 60 * 24 * 400
	});
}

/** The reply this device sent, if any, and whether replies are open. */
export const GET: RequestHandler = async ({ params, locals, cookies }) => {
	const inv = await load(params.slug ?? '', locals);
	const own = inv.id && locals.db ? await ownRsvp(locals.db, inv.id, cookies.get(rsvpCookieName(inv.id))) : undefined;
	return json({ open: rsvpOpen(inv.content), sample: !inv.id, own: own ? view(own) : null }, { headers: noStore });
};

export const POST: RequestHandler = async ({ params, locals, cookies, request }) => {
	const inv = await load(params.slug ?? '', locals);
	if (!inv.id || !locals.db) return fail(403, 'sample');
	if (!rsvpOpen(inv.content)) return fail(403, 'closed');

	const ip = request.headers.get('cf-connecting-ip');
	if (!(await hit(env.DB, await limitKey(`rsvp:${inv.id}`, ipBucket(ip)), PER_IP_PER_HOUR, 3600)).allowed) {
		return json({ ok: false, error: 'rate_limited' }, { status: 429, headers: { ...noStore, 'retry-after': '600' } });
	}

	let body;
	try {
		body = rsvpBodySchema.safeParse(await request.json());
	} catch {
		return fail(400, 'invalid');
	}
	if (!body.success) return fail(400, 'invalid');
	// A form left open before revision tracking cannot tell a new reply from an
	// edit of a reply that has since been removed. Reload before submitting it.
	if (body.data.revision === undefined) return fail(409, 'changed');

	const secret = turnstileSecret(env.TURNSTILE_SITE_KEY, (env as { TURNSTILE_SECRET?: string }).TURNSTILE_SECRET);
	if (!secret) return fail(503, 'unavailable');
	if (!(await verifyTurnstile(secret, body.data.turnstileToken ?? '', ip))) return fail(400, 'check');

	const checked = validateRsvp(inv.content, body.data);
	if (!checked.ok) return fail(400, checked.error);

	// Only the device that sent a reply can change it (its cookie); others can add a new household.
	const own = await ownRsvp(locals.db, inv.id, cookies.get(rsvpCookieName(inv.id)));
	if (body.data.revision !== (own ? rsvpRevision(own) : null)) return fail(409, 'changed');
	const alternatePhone = alternateLocalPhone(body.data.phone, checked.input.phone);
	const saved = await saveRsvp(locals.db, inv.id, checked.input, own, undefined, undefined, alternatePhone);
	if (!saved.ok) {
		// Older forms already give device and host instructions for the taken response.
		const reason = saved.reason === 'phone_country' && !body.data.region ? 'taken' : saved.reason;
		return fail(reason === 'full' ? 403 : 409, reason);
	}
	const { row, cookie } = saved;
	setCookie(cookies, inv.id, cookie);
	return json({ ok: true, own: view(row) }, { headers: noStore });
};
