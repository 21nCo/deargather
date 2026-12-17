import { getAuth } from './auth.ts';
import { getDb } from './db/client.ts';
import { isReadOnly } from './read-only.ts';
import { LeftForLaterError } from './left-for-later.ts';
import { PAGE_LOOKUP_STEP, runRetention, type RetentionDeps, type RetentionReport } from './retention.ts';

/*
 * The daily retention run: a Cron Trigger (wrangler.jsonc) calls `scheduled()` in worker/entry.js,
 * which runs `runRetention` pass after pass, following `next` while `hasMore`, within RUN_LIMITS.
 * Whatever is left waits for the next day; the invitation scan continues where this run stopped.
 *
 * Temporary (DGR-59): FlowFn's bounded D1 drain (FLOW-10, FLOW-14) will run this work instead, and
 * DGR-60 then deletes this module.
 */

export interface RunLimits {
	/**
	 * D1 queries this run may make. D1 allows 1,000 per Worker invocation (Workers Paid; a `batch()`
	 * counts once); the rest is margin. Past this, queries are refused before they reach D1.
	 */
	queryLimit: number;
	/** Queries kept free to start another pass: about what a pass that warns about or removes a full page of invitations uses. */
	passReserve: number;
	/** Passes per run at most. */
	maxPasses: number;
	/** No pass starts after this many milliseconds (a scheduled invocation may run for 15 minutes). */
	maxMs: number;
}

export const RUN_LIMITS: RunLimits = { queryLimit: 950, passReserve: 500, maxPasses: 10, maxMs: 5 * 60 * 1000 };

/** Counts from every pass of a run. */
const TOTALS = [
	'invitationsChecked', 'rsvpsRemoved', 'warningsSent', 'warningsFailed', 'invitationsRemoved', 'unusedMediaRemoved',
	'orphanedMediaInvitations', 'authRecordsRemoved', 'closuresFinished', 'closureFilesRemoved', 'closuresRemoved', 'closureLinksRemoved',
	'leftForLater'
] as const satisfies readonly (keyof RetentionReport)[];

export type RunTotals = Record<(typeof TOTALS)[number], number>;

export interface RunSummary {
	passes: number;
	/**
	 * Why the run stopped: all done; a bound; the query limit cut a pass short (its page is done again
	 * next time); or a pass that failed to read its page of invitations.
	 */
	stoppedBy: 'done' | 'passes' | 'time' | 'queries' | 'query limit' | 'no progress';
	/** Some step stopped at its limit: the next run does more. */
	hasMore: boolean;
	/** Where the next run continues the invitation scan; undefined to start from the beginning. */
	next?: string;
	/** Steps and warnings that failed, over every pass (each is logged by runRetention; work the query limit stopped isn't counted). */
	failures: number;
	queries: number;
	ms: number;
	/** Counts over every pass, including one the query limit cut short. */
	totals: RunTotals;
}

export interface RunDeps {
	/** One retention pass, continuing the invitation scan after `after`. */
	pass(after: string | undefined): Promise<RetentionReport>;
	/** D1 queries made so far in this invocation. */
	queries(): number;
	/** True once a query was refused for going over the run's query limit. */
	refused(): boolean;
	/** Milliseconds, for the wall-time bound. */
	clock(): number;
}

/**
 * Run passes from `start` until nothing is left or a bound in `limits` is reached. A pass that throws
 * ends the run, and so does the first pass running into the query limit (one pass should never need it).
 */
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
		for (const key of TOTALS) totals[key] += report[key];
		failures += report.failures.length + report.warningsFailed;
		const stop = (stoppedBy: RunSummary['stoppedBy'], hasMore: boolean, next: string | undefined): RunSummary => ({
			passes, stoppedBy, hasMore, next, failures, queries: deps.queries() - startQueries, ms: deps.clock() - startedAt, totals
		});
		if (deps.refused()) {
			// The rest of this pass was left for later (runRetention doesn't count it as failed): do its page again next time.
			if (passes === 1) throw new Error(`retention: one pass needed more than ${limits.queryLimit} D1 queries`);
			return stop('query limit', true, after);
		}
		heaviest = Math.max(heaviest, deps.queries() - before);
		const next = report.hasMore ? report.next : undefined;
		if (!report.hasMore) return stop('done', false, undefined);
		// The page lookup failed, so the scan stayed put: the next pass would fail the same way.
		if (report.failures.includes(PAGE_LOOKUP_STEP)) return stop('no progress', true, next);
		if (passes >= limits.maxPasses) return stop('passes', true, next);
		if (deps.clock() - startedAt >= limits.maxMs) return stop('time', true, next);
		// Start another pass only while one as heavy as the heaviest so far, or the reserve, still fits.
		if (deps.queries() + Math.max(heaviest, limits.passReserve) > limits.queryLimit) return stop('queries', true, next);
		after = next;
	}
}

/** Thrown, instead of querying D1, once a run has made its allowed number of queries. runRetention leaves that work for later. */
export class QueryLimitError extends LeftForLaterError {
	constructor(limit: number) {
		super(`this run's ${limit} D1 queries are used up; the rest waits for the next run`);
		this.name = 'QueryLimitError';
	}
}

/**
 * A D1 binding that counts the queries made through it (each statement run, each batch, each exec)
 * and refuses any query past `limit`.
 */
export function countQueries(d1: D1Database, limit = Infinity): { d1: D1Database; count: () => number; refused: () => boolean } {
	let queries = 0;
	let refused = false;
	/** Count one query and run it, or refuse it once the limit is reached. */
	const query = <T>(run: () => Promise<T>): Promise<T> => {
		if (queries >= limit) {
			refused = true;
			return Promise.reject(new QueryLimitError(limit));
		}
		queries++;
		return run();
	};
	const inner = new WeakMap<object, D1PreparedStatement>();
	const wrap = (statement: D1PreparedStatement): D1PreparedStatement => {
		const counted = {
			bind: (...values: unknown[]) => wrap(statement.bind(...values)),
			first: (column?: string) => query(() => (column === undefined ? statement.first() : statement.first(column))),
			run: () => query(() => statement.run()),
			all: () => query(() => statement.all()),
			raw: (options?: { columnNames?: boolean }) => query(() => statement.raw(options as { columnNames?: false }))
		} as unknown as D1PreparedStatement;
		inner.set(counted, statement);
		return counted;
	};
	const unwrap = (statements: D1PreparedStatement[]) => statements.map((s) => inner.get(s) ?? s);
	const session = (s: D1DatabaseSession): D1DatabaseSession => ({
		prepare: (sql: string) => wrap(s.prepare(sql)),
		batch: (statements: D1PreparedStatement[]) => query(() => s.batch(unwrap(statements))),
		getBookmark: () => s.getBookmark()
	}) as D1DatabaseSession;
	const counted = {
		prepare: (sql: string) => wrap(d1.prepare(sql)),
		batch: (statements: D1PreparedStatement[]) => query(() => d1.batch(unwrap(statements))),
		exec: (sql: string) => query(() => d1.exec(sql)),
		withSession: (constraint?: Parameters<D1Database['withSession']>[0]) => session(d1.withSession(constraint)),
		dump: () => d1.dump()
	} as unknown as D1Database;
	return { d1: counted, count: () => queries, refused: () => refused };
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
	const counted = countQueries(env.DB, limits.queryLimit);
	const deps: RetentionDeps = {
		db: getDb(counted.d1),
		d1: counted.d1,
		bucket: env.MEDIA,
		auth: getAuth({ ...env, DB: counted.d1 }),
		mail: env
	};
	// A cursor that can't be read or written is a failed run: retried every day, the scan could stay on its first pages.
	let cursorFailed = false;
	let start: string | undefined;
	try {
		start = (await env.CACHE.get(CURSOR_KEY)) ?? undefined;
	} catch (error) {
		cursorFailed = true;
		console.error('retention: could not read where the last run stopped; starting from the first invitation', error);
	}
	// Each pass uses the time it starts at (never the trigger's scheduled time).
	const summary = await runPasses(
		{ pass: (after) => runRetention(deps, { now: new Date(), after }), queries: counted.count, refused: counted.refused, clock: Date.now },
		start,
		limits
	);
	// After a failed read the stored cursor may still be good: leave it rather than replace it with this run's.
	if (!cursorFailed) {
		try {
			if (summary.next) await env.CACHE.put(CURSOR_KEY, summary.next);
			else await env.CACHE.delete(CURSOR_KEY);
		} catch (error) {
			cursorFailed = true;
			console.error('retention: could not record where this run stopped', error);
		}
	}
	// Counts and timings only (no invitation id).
	const counts = JSON.stringify({ ...summary, next: undefined });
	if (summary.failures || cursorFailed) {
		console.error('retention: run finished with failures', counts);
		throw new Error(`retention: ${summary.failures} steps or warnings failed${cursorFailed ? '; reading or recording the cursor failed' : ''}`);
	}
	console.info('retention: run finished', counts);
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
