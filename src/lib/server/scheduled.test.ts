import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sessions, users } from './db/generated/authfn-schema.ts';
import { getAuth } from './auth.ts';
import { accountClosures, invitations } from './db/app-schema.ts';
import { getDb } from './db/client.ts';
import { createInvitation, publishInvitation } from './invitations.ts';
import { invitationRetention } from './retention-policy.ts';
import { runRetention, type RetentionReport } from './retention.ts';
import { countQueries, CURSOR_KEY, QueryLimitError, runPasses, scheduled, scheduledRetention, type RunDeps, type RunLimits } from './scheduled.ts';
import { oauthHarness } from './test-oauth.ts';
import { memoryBucket } from './test-r2.ts';

const worker = vi.hoisted(() => {
	const platform = { env: {} as Record<string, unknown> };
	(globalThis as Record<string, unknown>).__sveltekit_cloudflare_platform = platform;
	return platform;
});

// The real pass, spied on so a test can see its arguments or replace one result.
const retention = vi.hoisted(() => ({ run: undefined as unknown as ReturnType<typeof vi.fn> }));
vi.mock('./retention.ts', async (original) => {
	const actual = await original<typeof import('./retention.ts')>();
	retention.run = vi.fn(actual.runRetention);
	return { ...actual, runRetention: retention.run };
});

const ORIGIN = 'https://deargather.test';
const DAY = 24 * 60 * 60 * 1000;
const T0 = Date.parse('2027-01-01T00:00:00Z');
const LIMITS: RunLimits = { queryLimit: 1000, passReserve: 500, maxPasses: 10, maxMs: 60_000 };

beforeEach(() => void vi.useFakeTimers({ toFake: ['Date'] }));
afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
	retention.run.mockClear();
});

function report(fields: Partial<RetentionReport> = {}): RetentionReport {
	return {
		invitationsChecked: 0, rsvpsRemoved: 0, warningsSent: 0, warningsFailed: 0, invitationsRemoved: 0, unusedMediaRemoved: 0,
		orphanedMediaInvitations: 0, authRecordsRemoved: 0, closuresFinished: 0, closureFilesRemoved: 0, closuresRemoved: 0,
		closureLinksRemoved: 0, failures: [], leftForLater: 0, hasMore: false, ...fields
	};
}

/**
 * Passes that return `reports` in order, each costing `cost` queries and `ms` milliseconds. Pass
 * number `refuseOn` runs into the query limit.
 */
function fakeRun(reports: RetentionReport[], cost = 10, ms = 0, refuseOn = 0) {
	let queries = 0;
	let now = 0;
	let refused = false;
	const afters: (string | undefined)[] = [];
	const deps: RunDeps = {
		pass: async (after) => {
			afters.push(after);
			queries += cost;
			now += ms;
			if (afters.length === refuseOn) refused = true;
			const next = reports.shift();
			if (!next) throw new Error('no more passes expected');
			return next;
		},
		queries: () => queries,
		refused: () => refused,
		clock: () => now
	};
	return { deps, afters };
}

describe('runPasses', () => {
	it('follows next while there is more, adds up the counts and stops when all is done', async () => {
		const { deps, afters } = fakeRun([
			report({ invitationsChecked: 50, rsvpsRemoved: 2, next: 'b', hasMore: true }),
			report({ invitationsChecked: 50, authRecordsRemoved: 3, next: 'c', hasMore: true }),
			report({ invitationsChecked: 7, warningsSent: 1 })
		]);
		const summary = await runPasses(deps, 'a', LIMITS);
		expect(afters).toEqual(['a', 'b', 'c']);
		expect(summary).toMatchObject({ passes: 3, stoppedBy: 'done', hasMore: false, next: undefined, failures: 0, queries: 30 });
		expect(summary.totals).toMatchObject({ invitationsChecked: 107, rsvpsRemoved: 2, authRecordsRemoved: 3, warningsSent: 1 });
	});

	it('restarts the invitation scan when another step has more but the scan reached the end', async () => {
		const { deps, afters } = fakeRun([report({ hasMore: true }), report()]);
		expect(await runPasses(deps, 'x', LIMITS)).toMatchObject({ passes: 2, stoppedBy: 'done' });
		expect(afters).toEqual(['x', undefined]);
	});

	it('stops at the pass limit and says where to continue', async () => {
		const many = Array.from({ length: 5 }, (_, i) => report({ next: `id${i}`, hasMore: true }));
		const { deps } = fakeRun(many);
		expect(await runPasses(deps, undefined, { ...LIMITS, maxPasses: 3 })).toMatchObject({ passes: 3, stoppedBy: 'passes', hasMore: true, next: 'id2' });
	});

	it('starts no pass after the time limit', async () => {
		const many = Array.from({ length: 5 }, (_, i) => report({ next: `id${i}`, hasMore: true }));
		const { deps } = fakeRun(many, 10, 25_000);
		// 25 s, 50 s, then 75 s is past the 60 s limit.
		expect(await runPasses(deps, undefined, LIMITS)).toMatchObject({ passes: 3, stoppedBy: 'time', next: 'id2' });
	});

	it('starts another pass only while the reserve, or the heaviest pass so far, still fits in the query limit', async () => {
		const many = () => Array.from({ length: 5 }, (_, i) => report({ next: `id${i}`, hasMore: true }));
		// 300 + 500 fits; 600 + 500 does not.
		const light = fakeRun(many(), 300);
		expect(await runPasses(light.deps, undefined, LIMITS)).toMatchObject({ passes: 2, stoppedBy: 'queries', queries: 600, next: 'id1' });
		// A pass heavier than the reserve counts instead: 450 + 450 fits; 900 + 450 does not.
		const heavy = fakeRun(many(), 450);
		expect(await runPasses(heavy.deps, undefined, { ...LIMITS, passReserve: 100 })).toMatchObject({ passes: 2, stoppedBy: 'queries', queries: 900 });
	});

	it('stops when a pass failed without moving the invitation scan on', async () => {
		const { deps } = fakeRun([report({ failures: ['invitation page lookup'], next: 'a', hasMore: true }), report()]);
		expect(await runPasses(deps, 'a', LIMITS)).toMatchObject({ passes: 1, stoppedBy: 'no progress', failures: 1, hasMore: true, next: 'a' });
	});

	it('keeps going past other failed steps and counts failed warnings as failures', async () => {
		const { deps } = fakeRun([report({ failures: ['removal of invitation x'], warningsFailed: 1, next: 'b', hasMore: true }), report()]);
		expect(await runPasses(deps, 'a', LIMITS)).toMatchObject({ passes: 2, stoppedBy: 'done', failures: 2 });
		// A scan that started from the beginning and reached the end, with another step still behind.
		const fresh = fakeRun([report({ failures: ['rate-limit cleanup'], hasMore: true }), report()]);
		expect(await runPasses(fresh.deps, undefined, LIMITS)).toMatchObject({ passes: 2, stoppedBy: 'done', failures: 1 });
	});

	it('does a page again next time when the query limit cut its pass short, still counting its real failures', async () => {
		const { deps } = fakeRun([
			report({ invitationsChecked: 50, next: 'b', hasMore: true }),
			report({ invitationsChecked: 50, failures: ['reply cleanup of invitation y'], warningsFailed: 1, next: 'c', hasMore: true })
		], 10, 0, 2);
		expect(await runPasses(deps, 'a', LIMITS)).toMatchObject({ passes: 2, stoppedBy: 'query limit', hasMore: true, next: 'b', failures: 2, totals: { invitationsChecked: 100 } });
	});

	it('fails the run when a single pass runs into the query limit', async () => {
		const { deps } = fakeRun([report({ next: 'b', hasMore: true })], 10, 0, 1);
		await expect(runPasses(deps, undefined, LIMITS)).rejects.toThrow('one pass needed more than 1000 D1 queries');
	});

	it('ends the run when a pass throws', async () => {
		const deps: RunDeps = { pass: () => Promise.reject(new Error('boom')), queries: () => 0, refused: () => false, clock: () => 0 };
		await expect(runPasses(deps, undefined, LIMITS)).rejects.toThrow('boom');
	});
});

describe('countQueries', () => {
	it('counts every statement run, batch and exec, and passes the real statements to batch', async () => {
		const calls: string[] = [];
		const statement = (sql: string): D1PreparedStatement => ({
			bind: (...values: unknown[]) => statement(`${sql} [${values.join(',')}]`),
			first: async () => (calls.push(`first ${sql}`), null),
			run: async () => (calls.push(`run ${sql}`), { results: [], success: true, meta: {} }),
			all: async () => (calls.push(`all ${sql}`), { results: [], success: true, meta: {} }),
			raw: async () => (calls.push(`raw ${sql}`), [])
		}) as unknown as D1PreparedStatement;
		let batched: D1PreparedStatement[] = [];
		const d1 = {
			prepare: statement,
			batch: async (statements: D1PreparedStatement[]) => ((batched = statements), []),
			exec: async () => ({ count: 1, duration: 0 })
		} as unknown as D1Database;
		const counted = countQueries(d1);
		const select = counted.d1.prepare('SELECT ?1');
		expect(counted.count()).toBe(0);
		await select.bind(1).first();
		await select.bind(2).all();
		await counted.d1.prepare('DELETE').run();
		await counted.d1.prepare('SELECT').raw();
		expect(calls).toEqual(['first SELECT ?1 [1]', 'all SELECT ?1 [2]', 'run DELETE', 'raw SELECT']);
		expect(counted.count()).toBe(4);
		const one = counted.d1.prepare('A').bind(1);
		await counted.d1.batch([one, counted.d1.prepare('B')]);
		expect(counted.count()).toBe(5);
		// The underlying binding gets its own statements, not the counting wrappers.
		expect(batched.map((s) => typeof s.bind)).toEqual(['function', 'function']);
		expect(batched[0]).not.toBe(one);
		await batched[0].first();
		expect(calls.at(-1)).toBe('first A [1]');
		await counted.d1.exec('PRAGMA');
		expect(counted.count()).toBe(6);
		expect(counted.refused()).toBe(false);
	});

	it('refuses queries past its limit without sending them', async () => {
		let sent = 0;
		const statement = { bind: () => statement, first: async () => (sent++, null), run: async () => (sent++, {}), all: async () => (sent++, {}), raw: async () => (sent++, []) };
		const d1 = { prepare: () => statement, batch: async () => (sent++, []), exec: async () => (sent++, {}) } as unknown as D1Database;
		const counted = countQueries(d1, 2);
		await counted.d1.prepare('A').run();
		await counted.d1.batch([counted.d1.prepare('B')]);
		await expect(counted.d1.prepare('C').bind(1).all()).rejects.toBeInstanceOf(QueryLimitError);
		await expect(counted.d1.batch([])).rejects.toThrow('2 D1 queries are used up');
		await expect(counted.d1.exec('D')).rejects.toBeInstanceOf(QueryLimitError);
		expect({ sent, count: counted.count(), refused: counted.refused() }).toEqual({ sent: 2, count: 2, refused: true });
	});
});

/** A D1 database with every migration, an in-memory bucket and KV namespace, and a controller and context. */
async function environment(overrides: Record<string, unknown> = {}) {
	const harness = await oauthHarness({ origin: ORIGIN });
	const kv = new Map<string, string>();
	const env = {
		DB: harness.d1,
		MEDIA: memoryBucket().bucket,
		CACHE: {
			get: async (key: string) => kv.get(key) ?? null,
			put: async (key: string, value: string) => void kv.set(key, value),
			delete: async (key: string) => void kv.delete(key)
		},
		PUBLIC_ORIGIN: ORIGIN,
		EMAIL_DELIVERY: 'log',
		MAIL_FROM: 'DearGather <no-reply@deargather.test>',
		READ_ONLY: '',
		...overrides
	} as unknown as Env;
	worker.env = env as unknown as Record<string, unknown>;
	const controller = { scheduledTime: 0, cron: '17 3 * * *', noRetry: vi.fn() } as unknown as ScheduledController & { noRetry: ReturnType<typeof vi.fn> };
	const waited: Promise<unknown>[] = [];
	const ctx = { waitUntil: (p: Promise<unknown>) => void waited.push(p), passThroughOnException: () => undefined, props: {} } as unknown as ExecutionContext;
	return { harness, env, kv, controller, ctx, waited };
}

describe('scheduled retention', () => {
	it('runs the real pass at the current time and removes only expired sign-in records', async () => {
		const info = vi.spyOn(console, 'info').mockImplementation(() => undefined);
		vi.setSystemTime(T0);
		const t = await environment();
		const old = await t.harness.signIn('old@example.com');
		vi.setSystemTime(T0 + 40 * DAY);
		const recent = await t.harness.signIn('recent@example.com');
		// The trigger's scheduled time is never used as "now".
		(t.controller as { scheduledTime: number }).scheduledTime = T0 - 400 * DAY;

		await scheduled(t.controller, t.env, t.ctx);
		expect(t.waited).toHaveLength(1);
		await t.waited[0];
		expect(retention.run).toHaveBeenCalledTimes(1);
		const [, options] = retention.run.mock.calls[0] as [unknown, { now: Date; after?: string }];
		expect(options.now.getTime()).toBe(T0 + 40 * DAY);
		expect(options.after).toBeUndefined();

		const left = await t.harness.db.select({ userId: sessions.userId }).from(sessions).all();
		expect(left.map((s) => s.userId)).toEqual([recent.userId]);
		expect(await t.harness.db.select().from(users).where(eq(users.id, old.userId)).get()).toBeDefined();
		expect(t.kv.has(CURSOR_KEY)).toBe(false);

		// One summary line: counts and timings, no addresses or ids.
		const lines = info.mock.calls.filter(([line]) => String(line).startsWith('retention:'));
		expect(lines).toHaveLength(1);
		const logged = JSON.parse(String(lines[0][1]));
		expect(logged).toMatchObject({ passes: 1, stoppedBy: 'done', failures: 0 });
		expect(logged.totals.authRecordsRemoved).toBeGreaterThan(0);
		expect(logged.queries).toBeGreaterThan(0);
		expect(JSON.stringify(info.mock.calls)).not.toMatch(/@example\.com/);
		expect(JSON.stringify(info.mock.calls)).not.toContain(old.userId);
		expect(t.controller.noRetry).not.toHaveBeenCalled();
	});

	it('continues where the last run stopped and records where this one stopped', async () => {
		vi.spyOn(console, 'info').mockImplementation(() => undefined);
		const t = await environment();
		t.kv.set(CURSOR_KEY, 'inv-b');
		retention.run.mockResolvedValueOnce(report({ invitationsChecked: 50, next: 'inv-c', hasMore: true }));
		const first = await scheduledRetention(t.env, { ...LIMITS, maxPasses: 1 });
		expect(first).toMatchObject({ stoppedBy: 'passes', next: 'inv-c' });
		expect((retention.run.mock.calls[0] as [unknown, { after?: string }])[1].after).toBe('inv-b');
		expect(t.kv.get(CURSOR_KEY)).toBe('inv-c');

		retention.run.mockResolvedValueOnce(report({ invitationsChecked: 3 }));
		expect(await scheduledRetention(t.env, LIMITS)).toMatchObject({ stoppedBy: 'done' });
		expect((retention.run.mock.calls[1] as [unknown, { after?: string }])[1].after).toBe('inv-c');
		expect(t.kv.has(CURSOR_KEY)).toBe(false);
	});

	it('starts from the beginning when the cursor cannot be read, and fails the invocation', async () => {
		const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
		const t = await environment();
		t.kv.set(CURSOR_KEY, 'inv-y');
		(t.env.CACHE as unknown as { get: () => Promise<never> }).get = () => Promise.reject(new Error('kv down'));
		retention.run.mockResolvedValueOnce(report({ invitationsChecked: 50, next: 'inv-b', hasMore: true }));
		await expect(scheduledRetention(t.env, { ...LIMITS, maxPasses: 1 })).rejects.toThrow('reading or recording the cursor failed');
		expect((retention.run.mock.calls[0] as [unknown, { after?: string }])[1].after).toBeUndefined();
		// The stored cursor may still be good, so it is left as it was.
		expect(t.kv.get(CURSOR_KEY)).toBe('inv-y');
		expect(error).toHaveBeenCalledWith('retention: could not read where the last run stopped; starting from the first invitation', expect.any(Error));
	});

	it('fails the invocation when it cannot record where it stopped', async () => {
		const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
		const t = await environment();
		(t.env.CACHE as unknown as { put: () => Promise<never> }).put = () => Promise.reject(new Error('kv down'));
		retention.run.mockResolvedValueOnce(report({ next: 'inv-q', hasMore: true }));
		await expect(scheduledRetention(t.env, { ...LIMITS, maxPasses: 1 })).rejects.toThrow('reading or recording the cursor failed');
		expect(error).toHaveBeenCalledWith('retention: could not record where this run stopped', expect.any(Error));
	});

	it('refuses D1 queries past the run limit, through the database and AuthFn clients alike', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => undefined);
		const t = await environment();
		// The real pass makes more than three queries.
		await expect(scheduledRetention(t.env, { ...LIMITS, queryLimit: 3 })).rejects.toThrow('one pass needed more than 3 D1 queries');
	});

	it('fails the invocation, without a retry, when the run throws', async () => {
		const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
		const t = await environment();
		retention.run.mockRejectedValueOnce(new Error('D1 unavailable'));
		await expect(scheduled(t.controller, t.env, t.ctx)).rejects.toThrow('D1 unavailable');
		await expect(t.waited[0]).rejects.toThrow('D1 unavailable');
		expect(error).toHaveBeenCalledWith('retention: scheduled run failed', expect.any(Error));
		expect(t.controller.noRetry).toHaveBeenCalled();
	});

	it('fails the invocation when a step or a warning failed, after recording where it stopped', async () => {
		const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
		const t = await environment();
		retention.run.mockResolvedValueOnce(report({ failures: ['closure cleanup'], warningsFailed: 1, next: 'inv-z', hasMore: true }));
		await expect(scheduledRetention(t.env, { ...LIMITS, maxPasses: 1 })).rejects.toThrow('retention: 2 steps or warnings failed');
		expect(t.kv.get(CURSOR_KEY)).toBe('inv-z');
		const summary = error.mock.calls.find(([line]) => line === 'retention: run finished with failures');
		expect(JSON.parse(String(summary![1]))).toMatchObject({ failures: 2, totals: { warningsFailed: 1 } });
		expect(String(summary![1])).not.toContain('inv-z');
	});

	it('does nothing in read-only mode', async () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
		const t = await environment({ READ_ONLY: '1' });
		expect(await scheduledRetention(t.env, LIMITS)).toBeUndefined();
		expect(retention.run).not.toHaveBeenCalled();
		expect(warn).toHaveBeenCalledWith('retention: skipped, read-only mode is on');
	});

	it('leaves work stopped by the query limit for later instead of counting it as failed, wherever the limit falls', async () => {
		vi.spyOn(console, 'info').mockImplementation(() => undefined);
		const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
		/**
		 * A database with a sign-in older than 30 days, an invitation whose removal warning is due, and a
		 * closed account whose OAuth erasure is still to be retried.
		 */
		const seeded = async () => {
			vi.setSystemTime(T0);
			const t = await environment();
			const host = await t.harness.signIn('host@example.com');
			const row = await createInvitation(t.harness.db, host.userId, { partner1: 'Asha', partner2: 'Ravi', date: '2027-02-13' });
			expect(await publishInvitation(t.harness.db, row.id, host.userId)).toBe(true);
			const policy = invitationRetention((await t.harness.db.select().from(invitations).where(eq(invitations.id, row.id)).get())!)!;
			await t.harness.db.insert(accountClosures).values({
				id: '00000000-0000-4000-8000-000000000001', userId: '00000000-0000-4000-8000-000000000002', email: 'closed@example.com',
				state: 'exported', closedAt: new Date(T0), expiresAt: new Date(T0 + 90 * DAY), createdAt: new Date(T0), updatedAt: new Date(T0)
			}).run();
			vi.setSystemTime(policy.warningAt + DAY);
			return t;
		};
		let completed = false;
		for (let limit = 0; !completed; limit++) {
			expect(limit).toBeLessThan(200);
			const t = await seeded();
			const counted = countQueries(t.env.DB, limit);
			const deps = { db: getDb(counted.d1), d1: counted.d1, bucket: t.env.MEDIA, auth: getAuth({ ...t.env, DB: counted.d1 }), mail: t.env };
			const pass = await runRetention(deps, { now: new Date() });
			expect({ limit, failures: pass.failures, warningsFailed: pass.warningsFailed }).toEqual({ limit, failures: [], warningsFailed: 0 });
			if (counted.refused()) {
				expect(pass.leftForLater).toBeGreaterThan(0);
				expect(pass.hasMore).toBe(true);
			} else {
				// The whole pass fitted: the warning went out and the old session was removed.
				expect(pass).toMatchObject({ warningsSent: 1, closuresFinished: 1, leftForLater: 0 });
				expect(pass.authRecordsRemoved).toBeGreaterThan(0);
				completed = true;
			}
		}
		// Refused queries are not logged as failures.
		expect(error.mock.calls).toEqual([]);
	});
});
