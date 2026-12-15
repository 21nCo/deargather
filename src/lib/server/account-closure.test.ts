import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { accountClosureFiles, accountClosures, guests, invitations, mediaFiles, rsvps } from './db/app-schema.ts';
import { api_keys, oauth_provider_consents, oauth_provider_grants, oauth_provider_tokens, otp_challenges, sessions, users } from './db/generated/authfn-schema.ts';
import {
	ABANDONED_EXPORT_MS,
	createRetrievalLink,
	EXPORT_DAYS,
	finishClosures,
	openExportFile,
	purgeClosures,
	retrievableExports
} from './account-closure.ts';
import { authenticateAgent, createAgentToken } from './agent-tokens.ts';
import { getAuth } from './auth.ts';
import { changeSlug, createInvitation, publishInvitation } from './invitations.ts';
import { listConnectedApps, verifyMcpAccessToken } from './oauth.ts';
import { saveRsvp } from './rsvps.ts';
import { oauthHarness, type Session } from './test-oauth.ts';
import { memoryBucket } from './test-r2.ts';

const worker = vi.hoisted(() => {
	const platform = { env: {} as Record<string, unknown> };
	(globalThis as Record<string, unknown>).__sveltekit_cloudflare_platform = platform;
	return platform;
});

const { fallback } = await import('../../routes/auth/[...path]/+server.ts');
const closedPage = await import('../../routes/closed-account/+page.server.ts');
const openPage = await import('../../routes/closed-account/open/+page.server.ts');
const { GET: exportFile } = await import('../../routes/closed-account/files/[closure]/[...path]/+server.ts');

/** A cookie jar and request event shaped like SvelteKit's, for page actions and endpoints. */
function routeEvent(db: unknown, url: string, init: { form?: Record<string, string>; jar?: Map<string, string>; params?: Record<string, string> } = {}) {
	const jar = init.jar ?? new Map<string, string>();
	const set: Array<{ name: string; value: string; options: Record<string, unknown> }> = [];
	const request = new Request(url, init.form
		? { method: 'POST', headers: { 'cf-connecting-ip': '192.0.2.1' }, body: new URLSearchParams(init.form) }
		: { headers: { 'cf-connecting-ip': '192.0.2.1' } });
	return {
		set,
		event: {
			request,
			url: new URL(url),
			params: init.params ?? {},
			locals: { db },
			setHeaders: () => undefined,
			cookies: {
				get: (name: string) => jar.get(name),
				set: (name: string, value: string, options: Record<string, unknown>) => {
					set.push({ name, value, options });
					jar.set(name, value);
				}
			}
		} as never
	};
}

const ORIGIN = 'https://deargather.test';
const DAY = 24 * 60 * 60 * 1000;
const T0 = Date.parse('2027-03-01T10:00:00Z');

async function setup() {
	const harness = await oauthHarness({ origin: ORIGIN });
	const r2 = memoryBucket();
	const env = { DB: harness.d1, MEDIA: r2.bucket, PUBLIC_ORIGIN: ORIGIN, EMAIL_DELIVERY: 'log', MAIL_FROM: 'DearGather <no-reply@deargather.test>' };
	worker.env = env;
	const auth = getAuth(env);
	const mail: string[] = [];
	vi.spyOn(console, 'info').mockImplementation((line: string) => void mail.push(String(line)));

	/** DELETE /auth/account through DearGather's route, as the account page sends it. */
	const closeAccount = (session: Session | null, confirm?: string, extra: Record<string, string> = {}) => {
		const body = JSON.stringify(confirm === undefined ? {} : { confirm });
		const request = new Request(`${ORIGIN}/auth/account`, {
			method: 'DELETE',
			headers: {
				'content-type': 'application/json',
				'content-length': String(new TextEncoder().encode(body).byteLength),
				...(session ? { cookie: session.cookie, 'x-authfn-csrf': decodeURIComponent(session.csrf) } : {}),
				...extra
			},
			body
		});
		return fallback({
			request,
			url: new URL(request.url),
			locals: { auth, db: harness.db, getSession: () => auth.provider.authenticate(request).catch(() => null) }
		} as unknown as Parameters<typeof fallback>[0]);
	};

	/** A host with two invitations (one published, with replies, guests and photos), an agent token and a connected app. */
	async function host(email: string, partner: string) {
		const session = await harness.signIn(email);
		const { db } = harness;
		const first = await createInvitation(db, session.userId, { partner1: partner, partner2: 'Ravi', date: '2027-02-13' });
		const second = await createInvitation(db, session.userId, { partner1: partner, partner2: 'Neel', date: '2027-04-13' });
		expect(await publishInvitation(db, first.id, session.userId)).toBe(true);
		expect((await saveRsvp(db, first.id, { name: 'Jay', phone: '+12025550120', events: { wedding: 2 }, meal: null, message: 'Congrats' })).ok).toBe(true);
		await db.insert(guests).values({ id: crypto.randomUUID(), invitationId: first.id, name: 'Jay', phone: '+12025550120', partySize: 2 }).run();
		const media = [first, second].map((inv, i) => `inv/${inv.id}/${String(i + 1).repeat(32)}.png`);
		for (const [i, key] of media.entries()) {
			const invitationId = key.split('/')[1];
			await r2.bucket.put(key, new Uint8Array([137, 80, 78, 71, i]), { customMetadata: { owner: session.userId, invitation: invitationId } });
			await db.insert(mediaFiles).values({ key, invitationId, bytes: 5, createdAt: 0 }).run();
		}
		const token = await createAgentToken(db, session.userId, 'Claude');
		if (!token.ok) throw new Error('token');
		const app = await harness.connect(session);
		return { session, email, invitations: [first, second], media, agentToken: token.token, accessToken: app.tokens.body.access_token };
	}

	const lastLink = () => {
		const line = mail.findLast((l) => l.includes('/closed-account/open#'));
		return line ? /#([A-Za-z0-9_-]+)/.exec(line)![1] : undefined;
	};

	return { ...harness, r2, auth, mail, closeAccount, host, lastLink };
}

beforeEach(() => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(T0);
});
afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
});

describe('account closure', () => {
	it('requires a signed-in session and the typed email address, and changes nothing otherwise', async () => {
		const t = await setup();
		const alice = await t.host('alice@example.com', 'Asha');
		expect((await t.closeAccount(null, alice.email)).status).toBe(401);
		expect((await t.closeAccount(alice.session)).status).toBe(400);
		expect((await t.closeAccount(alice.session, 'bob@example.com')).status).toBe(400);
		worker.env = { ...worker.env, MEDIA: undefined };
		expect((await t.closeAccount(alice.session, alice.email)).status).toBe(503);
		expect(await t.db.select().from(users).where(eq(users.id, alice.session.userId)).get()).toBeDefined();
		expect(await t.db.select().from(invitations).where(eq(invitations.ownerId, alice.session.userId)).all()).toHaveLength(2);
		expect(await t.db.select().from(accountClosures).all()).toHaveLength(0);
	});

	it('copies the export, removes all live account data, and lets only the verified former host download it for 90 days', async () => {
		const t = await setup();
		const alice = await t.host('alice@example.com', 'Asha');
		const bob = await t.host('bob@example.com', 'Maya');

		const response = await t.closeAccount(alice.session, ' Alice@Example.com ');
		expect(response.status).toBe(200);

		// Live data is gone: account, sessions, agent token, connected app, invitations, replies, guests, photos.
		const id = alice.session.userId;
		expect(await t.db.select().from(users).where(eq(users.id, id)).get()).toBeUndefined();
		expect(await t.db.select().from(sessions).where(eq(sessions.userId, id)).all()).toHaveLength(0);
		expect(await t.db.select().from(api_keys).where(eq(api_keys.userId, id)).all()).toHaveLength(0);
		expect(await t.db.select().from(otp_challenges).where(eq(otp_challenges.email, 'alice@example.com')).all()).toHaveLength(0);
		for (const table of [oauth_provider_grants, oauth_provider_tokens, oauth_provider_consents]) {
			expect(await t.db.select().from(table).where(eq(table.userId, id)).all()).toHaveLength(0);
		}
		expect(await authenticateAgent(t.db, alice.agentToken)).toBeUndefined();
		expect(await verifyMcpAccessToken(t.db, ORIGIN, alice.accessToken)).toBeNull();
		expect(await listConnectedApps(t.db, id, ORIGIN)).toEqual([]);
		for (const inv of alice.invitations) {
			expect(await t.db.select().from(invitations).where(eq(invitations.id, inv.id)).get()).toBeUndefined();
			expect(await t.db.select().from(rsvps).where(eq(rsvps.invitationId, inv.id)).all()).toHaveLength(0);
			expect(await t.db.select().from(guests).where(eq(guests.invitationId, inv.id)).all()).toHaveLength(0);
			expect(await t.db.select().from(mediaFiles).where(eq(mediaFiles.invitationId, inv.id)).all()).toHaveLength(0);
			expect(t.r2.keys(`inv/${inv.id}/`)).toEqual([]);
		}
		// The session cookie no longer works.
		expect(await t.auth.provider.authenticate(new Request(`${ORIGIN}/dashboard`, { headers: { cookie: alice.session.cookie } })).catch(() => null)).toBeNull();

		// Another host is untouched.
		expect(await t.db.select().from(invitations).where(eq(invitations.ownerId, bob.session.userId)).all()).toHaveLength(2);
		expect(t.r2.keys(bob.media[0])).toEqual([bob.media[0]]);
		expect(await verifyMcpAccessToken(t.db, ORIGIN, bob.accessToken)).not.toBeNull();
		expect(await authenticateAgent(t.db, bob.agentToken)).toBeDefined();

		// The closure is recorded with its 90-day deadline, and the private copy holds everything.
		const closure = (await t.db.select().from(accountClosures).where(eq(accountClosures.userId, id)).get())!;
		expect(closure).toMatchObject({ state: 'closed', email: 'alice@example.com' });
		expect(closure.closedAt!.getTime()).toBe(T0);
		expect(closure.expiresAt!.getTime()).toBe(T0 + EXPORT_DAYS * DAY);
		const [first, second] = alice.invitations;
		const paths = (await t.db.select().from(accountClosureFiles).where(eq(accountClosureFiles.closureId, closure.id)).all()).map((f) => f.path).sort();
		expect(paths).toEqual([
			'account.json',
			...[first, second].map((inv, i) => [
				`invitations/${inv.id}/invitation.json`,
				`invitations/${inv.id}/media/${String(i + 1).repeat(32)}.png`,
				`invitations/${inv.id}/rsvps.csv`
			]).flat()
		].sort());
		const account = JSON.parse(t.r2.text(`closure/${closure.id}/account.json`));
		expect(account).toMatchObject({ version: 1, account: { id, email: 'alice@example.com' }, invitations: [{ id: expect.any(String) }, { id: expect.any(String) }] });
		const record = JSON.parse(t.r2.text(`closure/${closure.id}/invitations/${first.id}/invitation.json`));
		expect(record.invitation).toMatchObject({ id: first.id, slug: first.slug });
		expect(record.rsvps).toMatchObject([{ name: 'Jay', phone: '+12025550120', events: { wedding: 2 }, message: 'Congrats' }]);
		expect(record.rsvps[0]).not.toHaveProperty('editTokenHash');
		expect(t.r2.text(`closure/${closure.id}/invitations/${first.id}/rsvps.csv`)).toContain('Jay');

		// The closing email carries a link; it opens the export without any session.
		const token = t.lastLink()!;
		expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
		const listed = (await retrievableExports(t.db, token))!;
		expect(listed.closures).toHaveLength(1);
		expect(listed.closures[0].files.map((f) => f.path).sort()).toEqual(paths);
		const photo = (await openExportFile({ db: t.db, bucket: t.r2.bucket }, token, closure.id, `invitations/${first.id}/media/${'1'.repeat(32)}.png`))!;
		expect([...new Uint8Array(await new Response(photo.body).arrayBuffer())]).toEqual([137, 80, 78, 71, 0]);
		expect(photo.contentType).toBe('image/png');
		expect(await openExportFile({ db: t.db, bucket: t.r2.bucket }, 'x'.repeat(43), closure.id, 'account.json')).toBeUndefined();
		expect(await openExportFile({ db: t.db, bucket: t.r2.bucket }, token, closure.id, 'missing.json')).toBeUndefined();

		// Bob closes too. Neither former host can open the other's export.
		expect((await t.closeAccount(bob.session, bob.email)).status).toBe(200);
		const bobToken = t.lastLink()!;
		const bobClosure = (await t.db.select().from(accountClosures).where(eq(accountClosures.userId, bob.session.userId)).get())!;
		expect(await openExportFile({ db: t.db, bucket: t.r2.bucket }, token, bobClosure.id, 'account.json')).toBeUndefined();
		expect(await openExportFile({ db: t.db, bucket: t.r2.bucket }, bobToken, closure.id, 'account.json')).toBeUndefined();
		expect((await retrievableExports(t.db, bobToken))!.closures.map((c) => c.id)).toEqual([bobClosure.id]);

		// Links expire after a day; a new one can be requested until the export deadline, and not at it.
		expect(await retrievableExports(t.db, token, new Date(T0 + DAY))).toBeUndefined();
		const deadline = closure.expiresAt!.getTime();
		const late = (await createRetrievalLink(t.db, 'ALICE@example.com', new Date(deadline - 1000)))!;
		expect(late.expiresAt.getTime()).toBe(deadline);
		expect(await openExportFile({ db: t.db, bucket: t.r2.bucket }, late.token, closure.id, 'account.json', new Date(deadline - 1))).toBeDefined();
		expect(await openExportFile({ db: t.db, bucket: t.r2.bucket }, late.token, closure.id, 'account.json', new Date(deadline))).toBeUndefined();
		expect(await createRetrievalLink(t.db, 'alice@example.com', new Date(deadline))).toBeUndefined();
		expect(await createRetrievalLink(t.db, 'nobody@example.com')).toBeUndefined();

		// Cleanup keeps the copy during the window and removes it at the deadline.
		expect(await purgeClosures({ db: t.db, bucket: t.r2.bucket }, new Date(deadline - 1))).toMatchObject({ closures: 0, files: 0 });
		expect(t.r2.keys(`closure/${closure.id}/`)).toHaveLength(paths.length);
		const purged = await purgeClosures({ db: t.db, bucket: t.r2.bucket }, new Date(deadline), 4);
		expect(purged).toMatchObject({ files: 4, hasMore: true });
		const rest = await purgeClosures({ db: t.db, bucket: t.r2.bucket }, new Date(deadline));
		expect(rest).toMatchObject({ hasMore: false });
		expect(t.r2.keys(`closure/${closure.id}/`)).toEqual([]);
		expect(await t.db.select().from(accountClosures).where(eq(accountClosures.id, closure.id)).get()).toBeUndefined();
		// Bob's export, closed at the same time, expires at the same deadline; nothing else was left behind.
		expect(t.r2.keys('closure/')).toEqual([]);
	});

	it('keeps everything when the export copy fails, and finishes on retry', async () => {
		const t = await setup();
		const alice = await t.host('alice@example.com', 'Asha');
		t.r2.fail('put', (key) => key.startsWith('closure/') && key.endsWith('.png'));
		const failed = await t.closeAccount(alice.session, alice.email);
		expect(failed.ok).toBe(false);
		expect(await t.db.select().from(users).where(eq(users.id, alice.session.userId)).get()).toBeDefined();
		expect(await t.db.select().from(invitations).where(eq(invitations.ownerId, alice.session.userId)).all()).toHaveLength(2);
		expect(t.r2.keys(alice.media[0])).toHaveLength(1);
		expect(await t.db.select().from(accountClosures).get()).toMatchObject({ state: 'exporting', closedAt: null, expiresAt: null });
		expect(await verifyMcpAccessToken(t.db, ORIGIN, alice.accessToken)).not.toBeNull();

		vi.setSystemTime(T0 + 60_000);
		expect((await t.closeAccount(alice.session, alice.email)).status).toBe(200);
		const closure = (await t.db.select().from(accountClosures).get())!;
		expect(closure).toMatchObject({ state: 'closed' });
		expect(closure.closedAt!.getTime()).toBe(T0 + 60_000);
		expect((await t.db.select().from(accountClosureFiles).all()).filter((f) => f.path.endsWith('.png'))).toHaveLength(2);
	});

	it('keeps the original deadline when removal fails after the copy, and exports invitations created before the retry', async () => {
		const t = await setup();
		const alice = await t.host('alice@example.com', 'Asha');
		const [, second] = alice.invitations;
		t.r2.fail('delete', (key) => key.startsWith(`inv/${second.id}/`));
		expect((await t.closeAccount(alice.session, alice.email)).ok).toBe(false);
		const first = (await t.db.select().from(accountClosures).get())!;
		expect(first).toMatchObject({ state: 'exported' });
		expect(first.closedAt!.getTime()).toBe(T0);
		// The host is still signed in and the copy is already retrievable.
		expect(await t.db.select().from(users).where(eq(users.id, alice.session.userId)).get()).toBeDefined();

		vi.setSystemTime(T0 + DAY);
		const late = await createInvitation(t.db, alice.session.userId, { partner1: 'Late', partner2: 'Add', date: '2027-05-01' });
		expect((await t.closeAccount(alice.session, alice.email)).status).toBe(200);
		const closure = (await t.db.select().from(accountClosures).get())!;
		expect(closure.state).toBe('closed');
		expect(closure.closedAt!.getTime()).toBe(T0);
		expect(closure.expiresAt!.getTime()).toBe(T0 + EXPORT_DAYS * DAY);
		const paths = (await t.db.select().from(accountClosureFiles).all()).map((f) => f.path);
		expect(paths).toContain(`invitations/${late.id}/invitation.json`);
		expect(paths).toContain(`invitations/${second.id}/invitation.json`);
		const manifest = JSON.parse(t.r2.text(`closure/${closure.id}/account.json`)) as { invitations: Array<{ id: string }> };
		expect(manifest.invitations.map((i) => i.id).sort()).toEqual([...alice.invitations.map((i) => i.id), late.id].sort());
		expect(await t.db.select().from(invitations).all()).toHaveLength(0);
		expect(t.r2.keys('inv/')).toEqual([]);
	});

	it('refuses bearer credentials and oversized confirmations', async () => {
		const t = await setup();
		const alice = await t.host('alice@example.com', 'Asha');
		expect((await t.closeAccount(alice.session, alice.email, { authorization: 'Bearer test-api-token' })).status).toBe(401);
		expect((await t.closeAccount(alice.session, alice.email, { 'content-length': '100000' })).status).toBe(413);
		expect(await t.db.select().from(accountClosures).all()).toHaveLength(0);
	});

	it('lets only one closure attempt work at a time', async () => {
		const t = await setup();
		const alice = await t.host('alice@example.com', 'Asha');
		let second: Response | undefined;
		t.r2.beforePut((key) => key.startsWith('closure/'), async () => {
			second = await t.closeAccount(alice.session, alice.email);
		});
		expect((await t.closeAccount(alice.session, alice.email)).status).toBe(200);
		expect(second?.ok).toBe(false);
		const closure = (await t.db.select().from(accountClosures).get())!;
		expect(closure).toMatchObject({ state: 'closed', leaseId: null });
		const record = JSON.parse(t.r2.text(`closure/${closure.id}/invitations/${alice.invitations[0].id}/invitation.json`));
		expect(record.rsvps).toHaveLength(1);
	});

	it('copies a reply that arrives during the copy before removing the invitation', async () => {
		const t = await setup();
		const alice = await t.host('alice@example.com', 'Asha');
		const [first] = alice.invitations;
		t.r2.beforePut((key) => key.endsWith(`${first.id}/rsvps.csv`), async () => {
			expect((await saveRsvp(t.db, first.id, { name: 'Late Guest', phone: '+12025550199', events: { wedding: 1 }, meal: null, message: null })).ok).toBe(true);
		});
		expect((await t.closeAccount(alice.session, alice.email)).status).toBe(200);
		const closure = (await t.db.select().from(accountClosures).get())!;
		const record = JSON.parse(t.r2.text(`closure/${closure.id}/invitations/${first.id}/invitation.json`));
		expect(record.rsvps.map((r: { name: string }) => r.name).sort()).toEqual(['Jay', 'Late Guest']);
		expect(await t.db.select().from(invitations).all()).toHaveLength(0);
	});

	it('copies a reply edited during the copy, even when the number of replies is unchanged', async () => {
		const t = await setup();
		const alice = await t.host('alice@example.com', 'Asha');
		const [first] = alice.invitations;
		t.r2.beforePut((key) => key.endsWith(`${first.id}/rsvps.csv`), async () => {
			// The guest edits their reply from the device that sent it (count unchanged, newer timestamp).
			await t.db.update(rsvps).set({ events: { wedding: 4 }, message: 'Edited', updatedAt: new Date(T0 + 5000) })
				.where(eq(rsvps.invitationId, first.id)).run();
		});
		expect((await t.closeAccount(alice.session, alice.email)).status).toBe(200);
		const closure = (await t.db.select().from(accountClosures).get())!;
		const record = JSON.parse(t.r2.text(`closure/${closure.id}/invitations/${first.id}/invitation.json`));
		expect(record.rsvps).toMatchObject([{ message: 'Edited', events: { wedding: 4 } }]);
	});

	it('copies an invitation again when its link changes during the copy', async () => {
		const t = await setup();
		const alice = await t.host('alice@example.com', 'Asha');
		const [first] = alice.invitations;
		t.r2.beforePut((key) => key.endsWith(`${first.id}/rsvps.csv`), async () => {
			expect(await changeSlug(t.db, first.id, alice.session.userId, 'asha-renamed-test')).toBe('ok');
		});
		expect((await t.closeAccount(alice.session, alice.email)).status).toBe(200);
		const closure = (await t.db.select().from(accountClosures).get())!;
		const record = JSON.parse(t.r2.text(`closure/${closure.id}/invitations/${first.id}/invitation.json`));
		expect(record.invitation.slug).toBe('asha-renamed-test');
	});

	it('stops an attempt that lost its lease before it removes anything', async () => {
		const t = await setup();
		const alice = await t.host('alice@example.com', 'Asha');
		t.r2.beforePut((key) => key.endsWith('account.json'), async () => {
			// The lease lapsed and another worker took it.
			await t.db.update(accountClosures).set({ leaseId: 'test-other-lease', leaseUntil: new Date(T0 + 3_600_000) }).run();
		});
		expect((await t.closeAccount(alice.session, alice.email)).ok).toBe(false);
		expect(await t.db.select().from(invitations).where(eq(invitations.ownerId, alice.session.userId)).all()).toHaveLength(2);
		expect(await t.db.select().from(users).where(eq(users.id, alice.session.userId)).get()).toBeDefined();
	});

	it('finishes a closure whose final OAuth erasure did not complete', async () => {
		const t = await setup();
		const alice = await t.host('alice@example.com', 'Asha');
		expect((await t.closeAccount(alice.session, alice.email)).status).toBe(200);
		await t.db.update(accountClosures).set({ state: 'exported' }).run();
		expect(await finishClosures(t.db)).toEqual({ finished: 1, hasMore: false });
		expect(await t.db.select().from(accountClosures).get()).toMatchObject({ state: 'closed' });
		expect(await finishClosures(t.db)).toEqual({ finished: 0, hasMore: false });

		// Still owed at the deadline: the files and email go, a bare record stays for the retry.
		await t.db.update(accountClosures).set({ state: 'exported' }).run();
		const deadline = (await t.db.select().from(accountClosures).get())!.expiresAt!;
		expect(await purgeClosures({ db: t.db, bucket: t.r2.bucket }, deadline)).toMatchObject({ closures: 1 });
		expect(t.r2.keys('closure/')).toEqual([]);
		expect(await t.db.select().from(accountClosureFiles).all()).toHaveLength(0);
		expect(await t.db.select().from(accountClosures).get()).toMatchObject({ state: 'exported', email: '', expiresAt: null });
		expect(await finishClosures(t.db)).toEqual({ finished: 1, hasMore: false });
		expect(await t.db.select().from(accountClosures).all()).toHaveLength(0);
	});

	it('removes an export that was never completed once it has been abandoned for a week', async () => {
		const t = await setup();
		const alice = await t.host('alice@example.com', 'Asha');
		t.r2.fail('put', (key) => key.startsWith('closure/') && key.endsWith('rsvps.csv'));
		expect((await t.closeAccount(alice.session, alice.email)).ok).toBe(false);
		expect(t.r2.keys('closure/').length).toBeGreaterThan(0);
		// The file whose upload failed is indexed as pending, so cleanup still knows its key; it isn't offered for download.
		expect((await t.db.select().from(accountClosureFiles).all()).some((f) => f.bytes === -1)).toBe(true);
		const deps = { db: t.db, bucket: t.r2.bucket };
		expect(await purgeClosures(deps, new Date(T0 + ABANDONED_EXPORT_MS - 1))).toMatchObject({ closures: 0 });
		expect(await purgeClosures(deps, new Date(T0 + ABANDONED_EXPORT_MS))).toMatchObject({ closures: 1 });
		expect(t.r2.keys('closure/')).toEqual([]);
		expect(await t.db.select().from(accountClosures).all()).toHaveLength(0);
		// The account itself was never closed.
		expect(await t.db.select().from(invitations).all()).toHaveLength(2);
	});

	it('serves the retrieval pages: request a link, open it once, then download with the scoped cookie', async () => {
		const t = await setup();
		const alice = await t.host('alice@example.com', 'Asha');
		expect((await t.closeAccount(alice.session, alice.email)).status).toBe(200);
		const closure = (await t.db.select().from(accountClosures).get())!;
		t.mail.length = 0;

		// Asking for a link answers the same for an unknown address, and sends nothing.
		const unknown = routeEvent(t.db, `${ORIGIN}/closed-account?/request`, { form: { email: 'nobody@example.com' } });
		expect(await closedPage.actions.request(unknown.event)).toEqual({ sent: true });
		expect(t.lastLink()).toBeUndefined();
		const asked = routeEvent(t.db, `${ORIGIN}/closed-account?/request`, { form: { email: 'Alice@Example.com' } });
		expect(await closedPage.actions.request(asked.event)).toEqual({ sent: true });
		const token = t.lastLink()!;
		expect(t.mail.at(-1)).toContain('to=alice@example.com');

		// Without the cookie the page offers only the request form; the file route refuses.
		const jar = new Map<string, string>();
		expect((await closedPage.load(routeEvent(t.db, `${ORIGIN}/closed-account`, { jar }).event) as { exports?: unknown }).exports).toBeUndefined();
		const params = { closure: closure.id, path: 'account.json' };
		await expect(exportFile(routeEvent(t.db, `${ORIGIN}/closed-account/files/${closure.id}/account.json`, { jar, params }).event))
			.rejects.toMatchObject({ status: 404 });

		// A bad token is refused; the emailed one sets a cookie scoped to the retrieval pages.
		expect(await openPage.actions.default(routeEvent(t.db, `${ORIGIN}/closed-account/open`, { form: { token: 'x'.repeat(43) }, jar }).event))
			.toMatchObject({ status: 400 });
		const opened = routeEvent(t.db, `${ORIGIN}/closed-account/open`, { form: { token }, jar });
		await expect(openPage.actions.default(opened.event)).rejects.toMatchObject({ status: 303, location: '/closed-account' });
		expect(opened.set[0]).toMatchObject({ name: 'dg.closure', options: { path: '/closed-account', httpOnly: true, secure: true, sameSite: 'lax' } });

		const page = (await closedPage.load(routeEvent(t.db, `${ORIGIN}/closed-account`, { jar }).event)) as {
			exports: { closures: Array<{ id: string; files: Array<{ path: string }> }> };
		};
		expect(page.exports.closures.map((c) => c.id)).toEqual([closure.id]);
		const response = await exportFile(routeEvent(t.db, `${ORIGIN}/closed-account/files/${closure.id}/account.json`, { jar, params }).event);
		expect(response.headers.get('content-type')).toBe('application/json');
		expect(response.headers.get('content-disposition')).toBe('attachment; filename="account.json"');
		expect(await response.json()).toMatchObject({ account: { id: alice.session.userId } });

		// Three requests an hour per address.
		for (let i = 0; i < 2; i++) await closedPage.actions.request(routeEvent(t.db, `${ORIGIN}/closed-account?/request`, { form: { email: 'alice@example.com' } }).event);
		expect(await closedPage.actions.request(routeEvent(t.db, `${ORIGIN}/closed-account?/request`, { form: { email: 'alice@example.com' } }).event))
			.toMatchObject({ status: 429 });
	});
});
