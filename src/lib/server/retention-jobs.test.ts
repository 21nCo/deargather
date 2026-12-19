import { readFileSync } from 'node:fs';
import { D1Adapter, d1SchemaStatements } from '@flowfn/core/adapters/d1';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sessions } from './db/generated/authfn-schema.ts';
import type { RetentionReport } from './retention.ts';
import {
	DRAIN, enqueuePass, KEEP_FINISHED_MS, MAX_RESTARTS, nextPass, RETENTION_QUEUE, runPass, scheduled, scheduledRetention, START_CRON, startRun, type PassData
} from './retention-jobs.ts';
import { oauthHarness } from './test-oauth.ts';
import { memoryBucket } from './test-r2.ts';

const worker = vi.hoisted(() => {
	const platform = { env: {} as Record<string, unknown> };
	(globalThis as Record<string, unknown>).__sveltekit_cloudflare_platform = platform;
	return platform;
});

// The real pass, spied on so a test can see its arguments or replace its result.
const retention = vi.hoisted(() => ({ run: undefined as unknown as ReturnType<typeof vi.fn> }));
vi.mock('./retention.ts', async (original) => {
	const actual = await original<typeof import('./retention.ts')>();
	retention.run = vi.fn(actual.runRetention);
	return { ...actual, runRetention: retention.run };
});

const ORIGIN = 'https://deargather.test';
const DAY = 24 * 60 * 60 * 1000;
// FlowFn compares deadlines with D1's own clock (here SQLite's, the real time), so faked times stay ahead of it.
const T0 = Date.now() + DAY;

beforeEach(() => void vi.useFakeTimers({ toFake: ['Date'] }));
afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
	retention.run.mockReset();
});

function report(fields: Partial<RetentionReport> = {}): RetentionReport {
	return {
		invitationsChecked: 0, rsvpsRemoved: 0, warningsSent: 0, warningsFailed: 0, invitationsRemoved: 0, unusedMediaRemoved: 0,
		orphanedMediaInvitations: 0, authRecordsRemoved: 0, closuresFinished: 0, closureFilesRemoved: 0, closuresRemoved: 0,
		closureLinksRemoved: 0, failures: [], leftForLater: 0, hasMore: false, ...fields
	};
}

/** A D1 database with every migration and an in-memory bucket, a controller for `cron` and a context. */
async function environment(overrides: Record<string, unknown> = {}, cron = START_CRON) {
	const harness = await oauthHarness({ origin: ORIGIN });
	const env = {
		DB: harness.d1,
		MEDIA: memoryBucket().bucket,
		PUBLIC_ORIGIN: ORIGIN,
		EMAIL_DELIVERY: 'log',
		MAIL_FROM: 'DearGather <no-reply@deargather.test>',
		READ_ONLY: '',
		...overrides
	} as unknown as Env;
	worker.env = env as unknown as Record<string, unknown>;
	const controller = { scheduledTime: 0, cron, noRetry: vi.fn() } as unknown as ScheduledController & { noRetry: ReturnType<typeof vi.fn> };
	const waited: Promise<unknown>[] = [];
	const ctx = { waitUntil: (p: Promise<unknown>) => void waited.push(p), passThroughOnException: () => undefined, props: {} } as unknown as ExecutionContext;
	const adapter = new D1Adapter({ db: harness.d1 });
	/** The stored passes, by run and pass number. */
	const passes = async () => (await adapter.getAllJobs(RETENTION_QUEUE)).map((job) => ({
		id: job.id, state: job.state, data: job.data as PassData, attemptsMade: job.attemptsMade ?? 0
	})).sort((a, b) => a.data.run.localeCompare(b.data.run) || a.data.pass - b.data.pass);
	return { harness, env, controller, ctx, waited, adapter, passes };
}

/** The `after` each runRetention call was given, in order. */
const afters = () => retention.run.mock.calls.map((call) => (call[1] as { after?: string }).after);

/** Mute the pass and drain log lines. */
function quiet() {
	return {
		info: vi.spyOn(console, 'info').mockImplementation(() => undefined),
		warn: vi.spyOn(console, 'warn').mockImplementation(() => undefined),
		error: vi.spyOn(console, 'error').mockImplementation(() => undefined)
	};
}

describe('FlowFn jobs table', () => {
	it('is created by migration 0015 exactly as @flowfn/core defines it', () => {
		const migration = readFileSync('migrations/0015_flowfn_jobs.sql', 'utf8')
			.split('--> statement-breakpoint')
			.map((sql) => sql.replace(/^--.*$/gm, '').trim().replace(/;$/, ''));
		expect(migration).toEqual(d1SchemaStatements());
	});
});

describe('scheduled retention on FlowFn', () => {
	it('starts a run on the daily trigger and runs its pass at the current time, removing only expired sign-in records', async () => {
		const { info } = quiet();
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
		const run = new Date(T0 + 40 * DAY).toISOString().slice(0, 10);
		expect(await t.passes()).toEqual([{ id: `${run}:1`, state: 'completed', data: { run, pass: 1 }, attemptsMade: 0 }]);

		// One line for the pass: counts only, no addresses or ids.
		const lines = info.mock.calls.filter(([line]) => String(line).startsWith('retention:'));
		expect(lines).toHaveLength(1);
		expect(lines[0][0]).toBe('retention: pass finished');
		const logged = JSON.parse(String(lines[0][1]));
		expect(logged).toMatchObject({ run, pass: 1, failures: 0, hasMore: false });
		expect(logged.authRecordsRemoved).toBeGreaterThan(0);
		expect(JSON.stringify(info.mock.calls)).not.toMatch(/@example\.com/);
		expect(JSON.stringify(info.mock.calls)).not.toContain(old.userId);
		expect(t.controller.noRetry).not.toHaveBeenCalled();
	});

	it('runs one pass per invocation and leaves the next queued for the next invocation, until the run is done', async () => {
		quiet();
		vi.setSystemTime(T0);
		const t = await environment();
		retention.run
			.mockResolvedValueOnce(report({ invitationsChecked: 50, next: 'inv-b', hasMore: true }))
			.mockResolvedValueOnce(report({ invitationsChecked: 50, next: 'inv-c', hasMore: true }))
			.mockResolvedValueOnce(report({ invitationsChecked: 3 }));
		const run = new Date(T0).toISOString().slice(0, 10);

		expect(await scheduledRetention(t.env, true)).toMatchObject({ completed: 1 });
		expect(afters()).toEqual([undefined]);
		expect((await t.passes()).map((p) => [p.id, p.state, p.data.after])).toEqual([
			[`${run}:1`, 'completed', undefined],
			[`${run}:2`, 'waiting', 'inv-b']
		]);

		// The frequent trigger continues the run; it starts none.
		expect(await scheduledRetention(t.env, false)).toMatchObject({ completed: 1 });
		expect(await scheduledRetention(t.env, false)).toMatchObject({ completed: 1 });
		expect(afters()).toEqual([undefined, 'inv-b', 'inv-c']);
		expect((await t.passes()).map((p) => p.state)).toEqual(['completed', 'completed', 'completed']);

		// Nothing left: an invocation runs nothing.
		expect(await scheduledRetention(t.env, false)).toEqual({ completed: 0, retried: 0, failed: 0, lost: 0, released: 0 });
		expect(retention.run).toHaveBeenCalledTimes(3);
	});

	it('starts no pass once its window has passed, leaving the work queued', async () => {
		quiet();
		vi.setSystemTime(T0);
		const t = await environment();
		expect(await scheduledRetention(t.env, true, { ...DRAIN, windowMs: 0 })).toMatchObject({ completed: 0 });
		expect(retention.run).not.toHaveBeenCalled();
		expect((await t.passes()).map((p) => p.state)).toEqual(['waiting']);
	});

	it('never runs one pass twice across two concurrent invocations', async () => {
		quiet();
		vi.setSystemTime(T0);
		const t = await environment();
		await startRun(t.adapter, new Date());
		let finish!: (value: RetentionReport) => void;
		retention.run.mockImplementationOnce(() => new Promise<RetentionReport>((resolve) => (finish = resolve)));

		const first = scheduledRetention(t.env, false);
		await vi.waitFor(() => expect(retention.run).toHaveBeenCalledTimes(1));
		// The first invocation holds the only pass: the second finds nothing to claim.
		expect(await scheduledRetention(t.env, false)).toMatchObject({ completed: 0, lost: 0 });
		finish(report());
		expect(await first).toMatchObject({ completed: 1 });
		expect(retention.run).toHaveBeenCalledTimes(1);

		// Two passes queued, two invocations at once: each runs a different one.
		const run = new Date(T0).toISOString().slice(0, 10);
		await enqueuePass(t.adapter, { run, pass: 5, after: 'inv-e' });
		await enqueuePass(t.adapter, { run, pass: 6, after: 'inv-f' });
		retention.run.mockResolvedValue(report());
		const results = await Promise.all([scheduledRetention(t.env, false), scheduledRetention(t.env, false)]);
		expect(results.map((r) => r?.completed)).toEqual([1, 1]);
		expect(afters().slice(1).sort()).toEqual(['inv-e', 'inv-f']);
	});

	it('runs a pass again once the invocation that claimed it stopped and its lease ran out', async () => {
		quiet();
		vi.setSystemTime(T0);
		const t = await environment();
		await startRun(t.adapter, new Date());
		// An invocation claimed it for a second and never finished.
		expect(await t.adapter.dequeueMany(RETENTION_QUEUE, 1, 1000)).toHaveLength(1);
		retention.run.mockResolvedValue(report());
		expect(await scheduledRetention(t.env, false)).toMatchObject({ completed: 0 });
		expect(retention.run).not.toHaveBeenCalled();
		await new Promise((resolve) => setTimeout(resolve, 1100));
		expect(await scheduledRetention(t.env, false)).toMatchObject({ completed: 1 });
		expect(retention.run).toHaveBeenCalledTimes(1);
	});

	it('queues the next pass before failing one whose steps failed, and FlowFn retries it later', async () => {
		const { error } = quiet();
		vi.setSystemTime(T0);
		const t = await environment();
		retention.run.mockResolvedValueOnce(report({ failures: ['closure cleanup'], warningsFailed: 1, next: 'inv-z', hasMore: true }));
		await scheduled(t.controller, t.env, t.ctx).catch(() => undefined);
		await expect(t.waited[0]).rejects.toThrow('retention: a pass failed; FlowFn retries it later');
		expect(t.controller.noRetry).toHaveBeenCalled();

		const [failed, next] = await t.passes();
		expect(failed).toMatchObject({ state: 'delayed', attemptsMade: 1 });
		expect(next).toMatchObject({ state: 'waiting', data: { pass: 2, after: 'inv-z' } });
		const summary = error.mock.calls.find(([line]) => line === 'retention: pass finished with failures');
		expect(JSON.parse(String(summary![1]))).toMatchObject({ failures: 2, warningsFailed: 1 });
		expect(String(summary![1])).not.toContain('inv-z');

		// The retry queues the same next pass again: the stored one is kept, never a second copy.
		expect(await enqueuePass(t.adapter, { ...next.data, after: 'inv-other' })).toBe(next.id);
		expect(await t.passes()).toHaveLength(2);
		expect((await t.passes())[1].data.after).toBe('inv-z');
	});

	it('queues no next pass when the invitation page could not be read: the retry starts from the same place', async () => {
		quiet();
		vi.setSystemTime(T0);
		const t = await environment();
		retention.run.mockResolvedValueOnce(report({ failures: ['invitation page lookup'], next: undefined, hasMore: true }));
		await expect(scheduledRetention(t.env, true)).rejects.toThrow('FlowFn retries it later');
		expect((await t.passes()).map((p) => [p.state, p.data.pass])).toEqual([['delayed', 1]]);
	});

	it('fails the invocation, without a platform retry, when the pass throws', async () => {
		const { error } = quiet();
		vi.setSystemTime(T0);
		const t = await environment();
		retention.run.mockRejectedValueOnce(new Error('D1 unavailable'));
		await expect(scheduled(t.controller, t.env, t.ctx)).rejects.toThrow('FlowFn retries it later');
		expect(error).toHaveBeenCalledWith('retention: scheduled run failed', expect.any(Error));
		expect(t.controller.noRetry).toHaveBeenCalled();
		expect((await t.passes())[0]).toMatchObject({ state: 'delayed', attemptsMade: 1 });
	});

	it('starts no run on the frequent trigger', async () => {
		quiet();
		vi.setSystemTime(T0);
		const t = await environment({}, '*/10 * * * *');
		await scheduled(t.controller, t.env, t.ctx);
		expect(await t.passes()).toEqual([]);
		expect(retention.run).not.toHaveBeenCalled();
	});

	it('lets an unfinished run continue instead of starting another, and starts each day once', async () => {
		const { warn } = quiet();
		vi.setSystemTime(T0);
		const t = await environment();
		expect(await startRun(t.adapter, new Date())).toBe(true);
		expect(await startRun(t.adapter, new Date())).toBe(false);
		expect(warn).toHaveBeenCalledWith('retention: the last run is still going; it continues instead of a new one');
		expect(await t.passes()).toHaveLength(1);

		// Once today's run has finished, starting it again does nothing until tomorrow.
		retention.run.mockResolvedValue(report());
		expect(await scheduledRetention(t.env, false)).toMatchObject({ completed: 1 });
		expect(await startRun(t.adapter, new Date())).toBe(false);
		const run = new Date(T0).toISOString().slice(0, 10);
		expect(warn).toHaveBeenCalledWith(`retention: the run for ${run} has already started; the next one starts tomorrow`);
		expect(await scheduledRetention(t.env, true)).toMatchObject({ completed: 0 });
		vi.setSystemTime(T0 + DAY);
		expect(await startRun(t.adapter, new Date())).toBe(true);
	});

	it('keeps finished passes while their run still has one queued, however old', async () => {
		quiet();
		vi.setSystemTime(T0);
		const t = await environment();
		const run = new Date(T0).toISOString().slice(0, 10);
		// Pass 1 failed and waits for its retry; pass 2, which it queued, already finished.
		retention.run.mockResolvedValueOnce(report({ failures: ['closure cleanup'], next: 'inv-b', hasMore: true }));
		await expect(scheduledRetention(t.env, true)).rejects.toThrow('FlowFn retries it later');
		retention.run.mockResolvedValueOnce(report());
		expect(await scheduledRetention(t.env, false)).toMatchObject({ completed: 1 });
		vi.setSystemTime(T0 + KEEP_FINISHED_MS + DAY);
		expect(await startRun(t.adapter, new Date())).toBe(false);
		expect((await t.passes()).map((p) => [p.id, p.state])).toEqual([[`${run}:1`, 'delayed'], [`${run}:2`, 'completed']]);
	});

	it('continues the scan to the last invitation, failures or not, and starts it over a bounded number of times', () => {
		const run = '2027-01-01';
		expect(nextPass({ run, pass: 1 }, report({ next: 'inv-b', hasMore: true }))).toEqual({ run, pass: 2, after: 'inv-b' });
		const failing = report({ next: 'inv-c', hasMore: true, failures: ['closure cleanup'], warningsFailed: 1 });
		expect(nextPass({ run, pass: 2, after: 'inv-b', restarts: 1 }, failing)).toEqual({ run, pass: 3, after: 'inv-c', restarts: 1 });
		// The scan ended, but another step has more (or keeps failing): the next pass starts the scan over.
		expect(nextPass({ run, pass: 3, after: 'inv-c' }, report({ hasMore: true }))).toEqual({ run, pass: 4, restarts: 1 });
		const stuck = report({ hasMore: true, failures: ['orphaned uploads of invitation x'] });
		expect(nextPass({ run, pass: 9, after: 'inv-c', restarts: MAX_RESTARTS - 1 }, stuck)).toEqual({ run, pass: 10, restarts: MAX_RESTARTS });
		// ...until the run has done that MAX_RESTARTS times.
		expect(nextPass({ run, pass: 12, after: 'inv-c', restarts: MAX_RESTARTS }, stuck)).toBeUndefined();
		// The page couldn't be read: this pass's retries continue the scan.
		expect(nextPass({ run, pass: 1 }, report({ hasMore: true, next: 'inv-a', failures: ['invitation page lookup'] }))).toBeUndefined();
		expect(nextPass({ run, pass: 1 }, report({ hasMore: false }))).toBeUndefined();
	});

	it('queues no next pass once it lost its lease: the pass runs again and queues it then', async () => {
		quiet();
		vi.setSystemTime(T0);
		const t = await environment();
		retention.run.mockResolvedValueOnce(report({ next: 'inv-b', hasMore: true }));
		const deps = {} as Parameters<typeof runPass>[0];
		const lost = AbortSignal.abort();
		await runPass(deps, t.adapter, { data: { run: '2027-01-01', pass: 1 }, signal: lost });
		expect(await t.passes()).toEqual([]);
	});

	it('ends a run that has started the scan over enough times, with work left', async () => {
		const { warn } = quiet();
		vi.setSystemTime(T0);
		const t = await environment();
		const deps = {} as Parameters<typeof runPass>[0];
		const live = new AbortController().signal;
		retention.run.mockResolvedValue(report({ hasMore: true }));
		await runPass(deps, t.adapter, { data: { run: '2027-01-01', pass: 7, after: 'inv-x', restarts: MAX_RESTARTS }, signal: live });
		expect(await t.passes()).toEqual([]);
		expect(warn).toHaveBeenCalledWith(
			`retention: the run for 2027-01-01 started the scan over ${MAX_RESTARTS} times and ends with work left; the next run does it`
		);
	});

	it('fails the invocation that fails a pass for good because its invocations kept stopping', async () => {
		const { error } = quiet();
		vi.setSystemTime(T0);
		const t = await environment();
		await startRun(t.adapter, new Date());
		const stall = async () => {
			expect(await t.adapter.dequeueMany(RETENTION_QUEUE, 1, 300)).toHaveLength(1);
			await new Promise((resolve) => setTimeout(resolve, 400));
		};
		await stall();
		// The first stall puts it back in the queue.
		expect(await t.adapter.recoverStalledJobs(RETENTION_QUEUE, 1)).toMatchObject([{ state: 'waiting' }]);
		await stall();
		await expect(scheduledRetention(t.env, false)).rejects.toThrow('retention: a pass failed on its last attempt');
		expect(retention.run).not.toHaveBeenCalled();
		expect((await t.passes())[0].state).toBe('failed');
		const line = error.mock.calls.find(([text]) => text === 'retention: a pass failed');
		expect(JSON.parse(String(line![1]))).toMatchObject({ stalled: 1 });
		// It is counted once, by the invocation that failed it.
		vi.setSystemTime(T0 + 10 * 60 * 1000);
		expect(await scheduledRetention(t.env, false)).toMatchObject({ completed: 0 });
	});

	it('starts the day\'s run when the only pass left was an expired claim that fails for good on the start', async () => {
		quiet();
		vi.setSystemTime(T0);
		const t = await environment();
		await startRun(t.adapter, new Date());
		const stall = async () => {
			expect(await t.adapter.dequeueMany(RETENTION_QUEUE, 1, 300)).toHaveLength(1);
			await new Promise((resolve) => setTimeout(resolve, 400));
		};
		await stall();
		await t.adapter.recoverStalledJobs(RETENTION_QUEUE, 1);
		await stall();
		// The next day's start finds only that expired claim: it fails it, starts the new run and runs its first pass.
		vi.setSystemTime(T0 + DAY);
		retention.run.mockResolvedValue(report());
		await expect(scheduledRetention(t.env, true)).rejects.toThrow('retention: a pass failed on its last attempt');
		const next = new Date(T0 + DAY).toISOString().slice(0, 10);
		expect((await t.passes()).map((p) => [p.data.run, p.state])).toEqual([
			[new Date(T0).toISOString().slice(0, 10), 'failed'],
			[next, 'completed']
		]);
	});

	it('still starts the day\'s run when the last claim expires just after the start checked, and the drain fails it', async () => {
		quiet();
		vi.setSystemTime(T0);
		const t = await environment();
		await startRun(t.adapter, new Date());
		expect(await t.adapter.dequeueMany(RETENTION_QUEUE, 1, 300)).toHaveLength(1);
		await new Promise((resolve) => setTimeout(resolve, 400));
		await t.adapter.recoverStalledJobs(RETENTION_QUEUE, 1);
		// Claimed again, and still live when the start checks; it expires before the drain recovers claims.
		expect(await t.adapter.dequeueMany(RETENTION_QUEUE, 1, 300)).toHaveLength(1);
		const original = D1Adapter.prototype.recoverStalledJobs;
		let calls = 0;
		vi.spyOn(D1Adapter.prototype, 'recoverStalledJobs').mockImplementation(async function (this: D1Adapter, queue, max) {
			if (++calls === 2) await new Promise((resolve) => setTimeout(resolve, 400));
			return original.call(this, queue, max);
		});
		vi.setSystemTime(T0 + DAY);
		await expect(scheduledRetention(t.env, true)).rejects.toThrow('retention: a pass failed on its last attempt');
		expect(calls).toBe(2);
		// The run starts after the drain; the next invocation runs its first pass.
		expect((await t.passes()).map((p) => [p.data.run, p.state])).toEqual([
			[new Date(T0).toISOString().slice(0, 10), 'failed'],
			[new Date(T0 + DAY).toISOString().slice(0, 10), 'waiting']
		]);
	});

	it('removes passes that finished over a week ago when a run starts', async () => {
		quiet();
		vi.setSystemTime(T0);
		const t = await environment();
		retention.run.mockResolvedValue(report());
		await scheduledRetention(t.env, true);
		vi.setSystemTime(T0 + KEEP_FINISHED_MS - DAY);
		await scheduledRetention(t.env, true);
		expect((await t.passes()).map((p) => p.state)).toEqual(['completed', 'completed']);
		vi.setSystemTime(T0 + KEEP_FINISHED_MS + DAY);
		await scheduledRetention(t.env, true);
		expect((await t.passes()).map((p) => p.data.run)).toEqual([
			new Date(T0 + KEEP_FINISHED_MS - DAY).toISOString().slice(0, 10),
			new Date(T0 + KEEP_FINISHED_MS + DAY).toISOString().slice(0, 10)
		]);
	});

	it('does nothing in read-only mode', async () => {
		const { warn } = quiet();
		const t = await environment({ READ_ONLY: '1' });
		expect(await scheduledRetention(t.env, true)).toBeUndefined();
		expect(retention.run).not.toHaveBeenCalled();
		expect(await t.passes()).toEqual([]);
		expect(warn).toHaveBeenCalledWith('retention: skipped, read-only mode is on');
	});
});
