import { getAuth } from './auth.ts';
import { getDb } from './db/client.ts';
import { isReadOnly } from './read-only.ts';
import { runRetention, type RetentionDeps, type RetentionReport } from './retention.ts';

/*
 * The daily retention run: a Cron Trigger (wrangler.jsonc) calls `scheduled()` in worker/entry.js,
 * which runs `runRetention` pass after pass, following `next` while `hasMore`, within RUN_LIMITS.
 * Whatever is left waits for the next day; the invitation scan continues where this run stopped.
 *
 * Temporary (DGR-59): FlowFn's bounded D1 drain (FLOW-10, FLOW-14) will run this work instead, and
 * DGR-60 then deletes this module.
 */

export interface RunLimits {
	/** D1 queries one Worker invocation may make (Workers Paid). A `batch()` counts once. */
	queryLimit: number;
	/** Queries kept free for one more pass: about what a pass that warns about or removes a full page of invitations uses. */
	passReserve: number;
	/** Passes per run at most. */
	maxPasses: number;
	/** No pass starts after this many milliseconds (a scheduled invocation may run for 15 minutes). */
	maxMs: number;
}

export const RUN_LIMITS: RunLimits = { queryLimit: 1000, passReserve: 500, maxPasses: 10, maxMs: 5 * 60 * 1000 };

/** Counts from every pass of a run. */
const TOTALS = [
	'invitationsChecked', 'rsvpsRemoved', 'warningsSent', 'warningsFailed', 'invitationsRemoved', 'unusedMediaRemoved',
	'orphanedMediaInvitations', 'authRecordsRemoved', 'closuresFinished', 'closureFilesRemoved', 'closuresRemoved', 'closureLinksRemoved'
] as const satisfies readonly (keyof RetentionReport)[];

export type RunTotals = Record<(typeof TOTALS)[number], number>;

export interface RunSummary {
	passes: number;
	/** Why the run stopped: all done, a bound, or a pass that failed without moving the invitation scan on. */
	stoppedBy: 'done' | 'passes' | 'time' | 'queries' | 'no progress';
	/** Some step stopped at its limit: the next run does more. */
	hasMore: boolean;
	/** Where the next run continues the invitation scan; undefined to start from the beginning. */
	next?: string;
	/** Steps that failed, over all passes (each is logged by runRetention). */
	failures: number;
	queries: number;
	ms: number;
	totals: RunTotals;
}

export interface RunDeps {
	/** One retention pass, continuing the invitation scan after `after`. */
	pass(after: string | undefined): Promise<RetentionReport>;
	/** D1 queries made so far in this invocation. */
	queries(): number;
	/** Milliseconds, for the wall-time bound. */
	clock(): number;
}

/** Run passes from `start` until nothing is left or a bound in `limits` is reached. A pass that throws ends the run. */
export async function runPasses(deps: RunDeps, start: string | undefined, limits: RunLimits = RUN_LIMITS): Promise<RunSummary> {
	const startedAt = deps.clock();
	const startQueries = deps.queries();
	const totals = Object.fromEntries(TOTALS.map((key) => [key, 0])) as RunTotals;
	let after = start;
	let passes = 0;
	let failures = 0;
	let heaviest = 0;
	for (;;) {
		const before = deps.queries();
		const report = await deps.pass(after);
		passes++;
		heaviest = Math.max(heaviest, deps.queries() - before);
		failures += report.failures.length;
		for (const key of TOTALS) totals[key] += report[key];
		const stop = (stoppedBy: RunSummary['stoppedBy']): RunSummary => ({
			passes, stoppedBy, hasMore: report.hasMore, next: report.hasMore ? report.next : undefined, failures,
			queries: deps.queries() - startQueries, ms: deps.clock() - startedAt, totals
		});
		if (!report.hasMore) return stop('done');
		// The invitation page lookup failed (the scan stayed put): the next pass would fail the same way.
		if (report.failures.length && report.next === after) return stop('no progress');
		if (passes >= limits.maxPasses) return stop('passes');
		if (deps.clock() - startedAt >= limits.maxMs) return stop('time');
		// Start another pass only while one as heavy as the heaviest so far, or the reserve, still fits.
		if (deps.queries() + Math.max(heaviest, limits.passReserve) > limits.queryLimit) return stop('queries');
		after = report.next;
	}
}

/** A D1 binding that counts the queries made through it (each statement run, each batch, each exec). */
export function countQueries(d1: D1Database): { d1: D1Database; count: () => number } {
	let queries = 0;
	const inner = new WeakMap<object, D1PreparedStatement>();
	const wrap = (statement: D1PreparedStatement): D1PreparedStatement => {
		const counted = {
			bind: (...values: unknown[]) => wrap(statement.bind(...values)),
			first: (column?: string) => (queries++, column === undefined ? statement.first() : statement.first(column)),
			run: () => (queries++, statement.run()),
			all: () => (queries++, statement.all()),
			raw: (options?: { columnNames?: boolean }) => (queries++, statement.raw(options as { columnNames?: false }))
		} as unknown as D1PreparedStatement;
		inner.set(counted, statement);
		return counted;
	};
	const unwrap = (statements: D1PreparedStatement[]) => statements.map((s) => inner.get(s) ?? s);
	const session = (s: D1DatabaseSession): D1DatabaseSession => ({
		prepare: (sql: string) => wrap(s.prepare(sql)),
		batch: (statements: D1PreparedStatement[]) => (queries++, s.batch(unwrap(statements))),
		getBookmark: () => s.getBookmark()
	}) as D1DatabaseSession;
	const counted = {
		prepare: (sql: string) => wrap(d1.prepare(sql)),
		batch: (statements: D1PreparedStatement[]) => (queries++, d1.batch(unwrap(statements))),
		exec: (sql: string) => (queries++, d1.exec(sql)),
		withSession: (constraint?: Parameters<D1Database['withSession']>[0]) => session(d1.withSession(constraint)),
		dump: () => d1.dump()
	} as unknown as D1Database;
	return { d1: counted, count: () => queries };
}

/** KV key holding the invitation id the next run continues after. */
export const CURSOR_KEY = 'retention:next-invitation';

/** One daily run against this environment's bindings. Throws when the run, or any step in it, failed. */
export async function scheduledRetention(env: Env, limits: RunLimits = RUN_LIMITS): Promise<RunSummary | undefined> {
	// The data is being moved to another database: nothing may change it.
	if (isReadOnly(env.READ_ONLY)) {
		console.warn('retention: skipped, read-only mode is on');
		return undefined;
	}
	const counted = countQueries(env.DB);
	const deps: RetentionDeps = {
		db: getDb(counted.d1),
		d1: counted.d1,
		bucket: env.MEDIA,
		auth: getAuth({ ...env, DB: counted.d1 }),
		mail: env
	};
	let start: string | undefined;
	try {
		start = (await env.CACHE.get(CURSOR_KEY)) ?? undefined;
	} catch (error) {
		// Start from the first invitation instead.
		console.error('retention: could not read where the last run stopped', error);
	}
	// Each pass uses the time it starts at (never the trigger's scheduled time).
	const summary = await runPasses({ pass: (after) => runRetention(deps, { now: new Date(), after }), queries: counted.count, clock: Date.now }, start, limits);
	try {
		if (summary.next) await env.CACHE.put(CURSOR_KEY, summary.next);
		else await env.CACHE.delete(CURSOR_KEY);
	} catch (error) {
		console.error('retention: could not record where this run stopped', error);
	}
	// Counts and timings only (no invitation id).
	const counts = { ...summary, next: undefined };
	const problems = summary.failures + summary.totals.warningsFailed;
	if (problems) {
		console.error('retention: run finished with failures', JSON.stringify(counts));
		throw new Error(`retention: ${summary.failures} steps and ${summary.totals.warningsFailed} warnings failed`);
	}
	console.info('retention: run finished', JSON.stringify(counts));
	return summary;
}

/** The Worker's `scheduled()` handler. */
export function scheduled(controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
	const run = scheduledRetention(env).then(
		() => undefined,
		(error: unknown) => {
			console.error('retention: scheduled run failed', error);
			// Tomorrow's run continues; an immediate retry would repeat the same failure.
			controller.noRetry();
			throw error;
		}
	);
	ctx.waitUntil(run);
	return run;
}
