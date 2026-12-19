import { D1Adapter } from '@flowfn/core/adapters/d1';
import { createQueueProducer, drainOnce, type DrainJob, type DrainOnceOptions, type DrainResult, type JobOptions } from '@flowfn/core/producer';
import { getAuth } from './auth.ts';
import { getDb } from './db/client.ts';
import { isReadOnly } from './read-only.ts';
import { PAGE_LOOKUP_STEP, runRetention, type RetentionDeps, type RetentionReport } from './retention.ts';

/*
 * Scheduled retention, run by FlowFn (@flowfn/core) from the Worker's Cron Triggers (wrangler.jsonc).
 *
 * Each retention pass (`runRetention`: one page of invitations plus the other bounded steps) is a job
 * in the FlowFn queue `retention`, stored in D1 (the `flowfn_jobs` table, migration 0015).
 *
 *   - The daily trigger (START_CRON) starts a run by queueing its first pass, unless the last run is
 *     still going or today's run has already started.
 *   - Every invocation, daily or frequent, drains one pass with FlowFn's `drainOnce`: FlowFn claims it
 *     under a lease, renews the lease while it runs, records it as completed, retries a failed pass with
 *     backoff, and gives a pass back to the queue when its invocation stops before it ran (or stalls
 *     while running it). Two invocations never run the same pass.
 *   - A pass that stops at its limit queues the next pass, continuing the invitation scan after `next`
 *     (see nextPass); the next invocation runs it. Every run scans every invitation. It ends with the
 *     first pass that leaves nothing to do, that fails for good without queueing another, or whose scan
 *     ended with work left after the run already started the scan over MAX_RESTARTS times.
 *
 * One pass per invocation keeps each invocation well inside the Workers limits (a pass makes up to
 * about 500 of the 1,000 D1 queries an invocation may make). DearGather keeps the triggers, the
 * `scheduled()` entry and `runRetention` with its periods (product policy from the privacy notice).
 */

/** The FlowFn queue holding the retention passes. */
export const RETENTION_QUEUE = 'retention';

/** The Cron Trigger that starts each day's run, at 03:17 UTC. The other trigger only continues it. */
export const START_CRON = '17 3 * * *';

/**
 * A pass: the run it belongs to (the UTC date it started), its number in that run, where its invitation
 * page starts, and how many times the run has started the invitation scan over (none when left out).
 */
export interface PassData {
	run: string;
	pass: number;
	after?: string;
	restarts?: number;
}

/** What a pass records as its result: counts only, never an invitation id or address. */
export type PassCounts = Omit<RetentionReport, 'failures' | 'next'> & { failures: number };

/**
 * A failed pass is tried twice more: it becomes ready 15 and then 30 minutes after each failure, and a
 * later invocation runs it (each runs one ready pass, oldest queued first). Its id is `<run>:<pass>`, so queueing a pass that is already stored (a retried
 * pass queueing its next one again) keeps the stored one.
 */
const PASS_OPTIONS: JobOptions = { attempts: 3, backoff: { type: 'exponential', delay: 15 * 60 * 1000 } };

/**
 * Finished passes are kept at least a week, and removed only when a new run starts, so no pass of the
 * run is still queued: a retried pass always finds the next pass it queued before and never queues it twice.
 */
export const KEEP_FINISHED_MS = 7 * 24 * 60 * 60 * 1000;

/** A pass whose invocations stopped while running it this many times, plus one, fails for good. */
const MAX_STALLED = 1;

/**
 * Times a run starts the invitation scan over because another step still had work when the scan ended.
 * Past it the run ends and the next day's run does the rest, so a step that keeps reporting more (or
 * keeps failing) never keeps a run going. Nine restarts give a run at least the 10 passes a day the
 * earlier daily run allowed, for the steps that don't depend on the scan (sign-in records, closures).
 */
export const MAX_RESTARTS = 9;

export interface DrainSettings {
	/** No pass starts this many milliseconds after the drain begins; one claimed but not started goes back to the queue. */
	windowMs: number;
	/** The running pass's lease, renewed every third of it. A pass whose invocation stops is run again once its lease ends. */
	leaseMs: number;
}

/** A scheduled invocation may run for 15 minutes; a pass starts within its first minute. */
export const DRAIN: DrainSettings = { windowMs: 60 * 1000, leaseMs: 60 * 1000 };

function retentionQueue(adapter: D1Adapter) {
	return createQueueProducer<PassData>(RETENTION_QUEUE, adapter);
}

/** Queue a pass; a pass with the same run and number already stored is kept as it is. */
export async function enqueuePass(adapter: D1Adapter, data: PassData): Promise<string> {
	const { id } = await retentionQueue(adapter).enqueue('pass', data, { ...PASS_OPTIONS, jobId: `${data.run}:${data.pass}` });
	return id;
}

function counts(report: RetentionReport): PassCounts {
	const { failures, next: _next, ...rest } = report;
	return { ...rest, failures: failures.length + report.warningsFailed };
}

/**
 * The pass to queue after this one, or undefined when the run ends here. A pass that left work
 * (`hasMore`) is followed by one that continues the invitation scan after `next`, even when some step
 * failed, so every run scans every invitation. When the scan ended but another step still has work, the
 * next pass starts the scan over, at most MAX_RESTARTS times a run. When the page couldn't be read the
 * scan stayed put: this pass's retries continue it instead.
 */
export function nextPass(data: PassData, report: RetentionReport): PassData | undefined {
	if (!report.hasMore || report.failures.includes(PAGE_LOOKUP_STEP)) return undefined;
	const restarts = data.restarts ?? 0;
	const next = { run: data.run, pass: data.pass + 1 };
	if (report.next !== undefined) return { ...next, after: report.next, ...(restarts ? { restarts } : {}) };
	return restarts < MAX_RESTARTS ? { ...next, restarts: restarts + 1 } : undefined;
}

/**
 * One pass, as a FlowFn job. A pass with more to do queues the next one first (see nextPass); then
 * failures fail the job, and FlowFn retries it (every step is safe to repeat). A pass that lost its
 * lease queues nothing: FlowFn runs it again, and that run queues the next pass.
 */
export async function runPass(deps: RetentionDeps, adapter: D1Adapter, job: Pick<DrainJob<PassData>, 'data' | 'signal'>): Promise<PassCounts> {
	const { run, pass, after } = job.data;
	// The time the pass starts at, never the trigger's scheduled time.
	const report = await runRetention(deps, { now: new Date(), after });
	const next = nextPass(job.data, report);
	if (next && !job.signal.aborted) await enqueuePass(adapter, next);
	else if (!next && report.hasMore && !report.failures.includes(PAGE_LOOKUP_STEP)) {
		console.warn(`retention: the run for ${run} started the scan over ${MAX_RESTARTS} times and ends with work left; the next run does it`);
	}
	const summary = counts(report);
	const line = JSON.stringify({ run, pass, ...summary });
	if (summary.failures) {
		console.error('retention: pass finished with failures', line);
		throw new Error(`retention: ${summary.failures} steps or warnings failed`);
	}
	console.info('retention: pass finished', line);
	return summary;
}

/**
 * Start a run unless the last one is still going or today's has already started: remove passes that
 * finished over KEEP_FINISHED_MS ago, then queue the run's first pass. True when this call started it.
 */
export async function startRun(adapter: D1Adapter, now: Date): Promise<boolean> {
	const stats = await adapter.getQueueStats(RETENTION_QUEUE);
	if (stats.waiting + stats.delayed + stats.active > 0) {
		console.warn('retention: the last run is still going; it continues instead of a new one');
		return false;
	}
	const run = now.toISOString().slice(0, 10);
	if (await adapter.getJob(RETENTION_QUEUE, `${run}:1`)) {
		console.warn(`retention: the run for ${run} has already started; the next one starts tomorrow`);
		return false;
	}
	for (const state of ['completed', 'failed']) await adapter.cleanJobs(RETENTION_QUEUE, KEEP_FINISHED_MS, state);
	await enqueuePass(adapter, { run, pass: 1 });
	return true;
}

/**
 * One scheduled invocation: start the day's run when `start`, then drain one pass. Throws when a pass
 * failed (FlowFn retries it later), one failed for good while the drain gave back expired claims, or the
 * drain itself failed.
 */
export async function scheduledRetention(env: Env, start: boolean, settings: DrainSettings = DRAIN): Promise<DrainResult | undefined> {
	// The data is being moved to another database: nothing may change it, the job queue included.
	if (isReadOnly(env.READ_ONLY)) {
		console.warn('retention: skipped, read-only mode is on');
		return undefined;
	}
	const adapter = new D1Adapter({ db: env.DB });
	// drainOnce gives back expired claims first, but doesn't count the passes that fails for good (their
	// invocations stopped while running them twice): count the rows every recovery here returns. Each
	// row is returned only to the invocation whose update changed it.
	let stalled = 0;
	const drained = Object.create(adapter) as D1Adapter;
	drained.recoverStalledJobs = async (queue, maxStalledCount) => {
		const recovered = await adapter.recoverStalledJobs(queue, maxStalledCount);
		stalled += recovered.filter((job) => job.state === 'failed').length;
		return recovered;
	};
	let started = false;
	if (start) {
		// Give back expired claims before deciding: an expired claim isn't a run still going, and one that
		// fails for good here must not stop today's run from starting.
		await drained.recoverStalledJobs(RETENTION_QUEUE, MAX_STALLED);
		started = await startRun(adapter, new Date());
	}
	const deps: RetentionDeps = { db: getDb(env.DB), d1: env.DB, bucket: env.MEDIA, auth: getAuth(env), mail: env };
	const options: DrainOnceOptions = {
		maxJobs: 1, deadlineMs: Date.now() + settings.windowMs, leaseMs: settings.leaseMs, maxStalledCount: MAX_STALLED
	};
	const before = stalled;
	const result = await drainOnce<PassData>({ name: RETENTION_QUEUE, adapter: drained }, { pass: (job) => runPass(deps, adapter, job) }, options);
	// A claim that expired after the check above, and that the drain then failed for good, may have been
	// all that held today's run back: check again (the next invocation runs its first pass).
	if (start && !started && stalled > before) await startRun(adapter, new Date());
	const line = JSON.stringify({ ...result, stalled });
	if (result.failed || result.retried || stalled) {
		console.error('retention: a pass failed', line);
		throw new Error(result.failed || stalled ? 'retention: a pass failed on its last attempt' : 'retention: a pass failed; FlowFn retries it later');
	}
	if (result.lost) console.warn('retention: lost a pass to another invocation or to its lease running out', line);
	return result;
}

/** The Worker's `scheduled()` handler, for every Cron Trigger. */
export function scheduled(controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
	const run = scheduledRetention(env, controller.cron === START_CRON).then(
		() => undefined,
		(error: unknown) => {
			console.error('retention: scheduled run failed', error);
			// FlowFn retries a failed pass itself, from a later invocation.
			controller.noRetry();
			throw error;
		}
	);
	ctx.waitUntil(run);
	return run;
}
