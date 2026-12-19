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
 *     still going.
 *   - Every invocation, daily or frequent, drains one pass with FlowFn's `drainOnce`: FlowFn claims it
 *     under a lease, renews the lease while it runs, records it as completed, retries a failed pass with
 *     backoff, and gives a pass back to the queue when its invocation stops before it ran (or stalls
 *     while running it). Two invocations never run the same pass.
 *   - A pass that stops at its limit queues the next pass, continuing the invitation scan after `next`;
 *     the next invocation runs it. The run ends with the first pass that leaves nothing to do.
 *
 * One pass per invocation keeps each invocation well inside the Workers limits (a pass makes up to
 * about 500 of the 1,000 D1 queries an invocation may make). DearGather keeps the triggers, the
 * `scheduled()` entry and `runRetention` with its periods (product policy from the privacy notice).
 */

/** The FlowFn queue holding the retention passes. */
export const RETENTION_QUEUE = 'retention';

/** The Cron Trigger that starts each day's run, at 03:17 UTC. The other trigger only continues it. */
export const START_CRON = '17 3 * * *';

/** A pass: the run it belongs to (the UTC date it started), its number in that run and where its invitation page starts. */
export interface PassData {
	run: string;
	pass: number;
	after?: string;
}

/** What a pass records as its result: counts only, never an invitation id or address. */
export type PassCounts = Omit<RetentionReport, 'failures' | 'next'> & { failures: number };

/**
 * A failed pass is tried twice more, 15 and 30 minutes later. Its id is `<run>:<pass>`, so queueing a
 * pass that is already queued (a retried pass queueing its next one again) keeps the stored one.
 */
const PASS_OPTIONS: JobOptions = { attempts: 3, backoff: { type: 'exponential', delay: 15 * 60 * 1000 } };

/**
 * Finished passes are kept a week, then removed when a run starts. Retries end within the hour, so a
 * retried pass always finds the next pass it queued before and never queues it twice.
 */
export const KEEP_FINISHED_MS = 7 * 24 * 60 * 60 * 1000;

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
 * One pass, as a FlowFn job. A pass that stops at its limit queues the next one first, so a failing step
 * never stops the scan; then failures fail the job, and FlowFn retries it (every step is safe to repeat).
 * When the invitation page couldn't be read the scan stayed put: the retry is the next pass.
 */
export async function runPass(deps: RetentionDeps, adapter: D1Adapter, job: Pick<DrainJob<PassData>, 'data'>): Promise<PassCounts> {
	const { run, pass, after } = job.data;
	// The time the pass starts at, never the trigger's scheduled time.
	const report = await runRetention(deps, { now: new Date(), after });
	if (report.hasMore && !report.failures.includes(PAGE_LOOKUP_STEP)) {
		await enqueuePass(adapter, { run, pass: pass + 1, after: report.next });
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
 * Start a run unless the last one is still going: queue its first pass, after removing passes that
 * finished over KEEP_FINISHED_MS ago. True when a run was started (or already queued for today).
 */
export async function startRun(adapter: D1Adapter, now: Date): Promise<boolean> {
	for (const state of ['completed', 'failed']) await adapter.cleanJobs(RETENTION_QUEUE, KEEP_FINISHED_MS, state);
	const stats = await adapter.getQueueStats(RETENTION_QUEUE);
	if (stats.waiting + stats.delayed + stats.active > 0) {
		console.warn('retention: the last run is still going; it continues instead of a new one');
		return false;
	}
	await enqueuePass(adapter, { run: now.toISOString().slice(0, 10), pass: 1 });
	return true;
}

/**
 * One scheduled invocation: start the day's run when `start`, then drain one pass. Throws when a pass
 * failed (FlowFn retries it later) or the drain itself failed.
 */
export async function scheduledRetention(env: Env, start: boolean, settings: DrainSettings = DRAIN): Promise<DrainResult | undefined> {
	// The data is being moved to another database: nothing may change it, the job queue included.
	if (isReadOnly(env.READ_ONLY)) {
		console.warn('retention: skipped, read-only mode is on');
		return undefined;
	}
	const adapter = new D1Adapter({ db: env.DB });
	if (start) await startRun(adapter, new Date());
	const deps: RetentionDeps = { db: getDb(env.DB), d1: env.DB, bucket: env.MEDIA, auth: getAuth(env), mail: env };
	const options: DrainOnceOptions = { maxJobs: 1, deadlineMs: Date.now() + settings.windowMs, leaseMs: settings.leaseMs };
	const result = await drainOnce<PassData>({ name: RETENTION_QUEUE, adapter }, { pass: (job) => runPass(deps, adapter, job) }, options);
	const line = JSON.stringify(result);
	if (result.failed || result.retried) {
		console.error('retention: a pass failed', line);
		throw new Error(result.failed ? 'retention: a pass failed on its last attempt' : 'retention: a pass failed; FlowFn retries it later');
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
