/**
 * Thrown by a dependency to stop retention work without it counting as a failure: the work is left
 * for a later pass. The scheduled run's D1 query limit uses it (src/lib/server/scheduled.ts).
 */
export class LeftForLaterError extends Error {
	override name = 'LeftForLaterError';
}

/** True when `error`, or an error it wraps (Drizzle and the database adapters keep the original as `cause`), is a LeftForLaterError. */
export function leftForLater(error: unknown): boolean {
	for (let e = error, depth = 0; e instanceof Error && depth < 10; e = e.cause, depth++) {
		if (e instanceof LeftForLaterError) return true;
	}
	return false;
}
