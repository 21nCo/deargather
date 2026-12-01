/**
 * Atomic fixed-window counters in D1.
 *
 * A single INSERT … ON CONFLICT … RETURNING statement increments and reads in one step, and
 * D1 (SQLite) runs statements one at a time, so concurrent requests can't all see the same
 * count. These are the only sign-in rate limits: authfn's own limiter is off (it shares one
 * counter across routes and writes KV on every request), and its per-challenge OTP attempt
 * counter is read-then-write, so it can't be relied on under bursts.
 */

/** The part of D1's API this module needs (also satisfied by a test adapter). */
export interface SqlRunner {
	prepare(sql: string): { bind(...values: unknown[]): { first<T = Record<string, unknown>>(): Promise<T | null> } };
}

const HIT_SQL = `INSERT INTO rate_limits (key, window_start, count) VALUES (?1, ?2, 1)
ON CONFLICT (key) DO UPDATE SET
  count = CASE WHEN rate_limits.window_start <= ?3 THEN 1 ELSE rate_limits.count + 1 END,
  window_start = CASE WHEN rate_limits.window_start <= ?3 THEN excluded.window_start ELSE rate_limits.window_start END
RETURNING count`;

export interface HitResult {
	allowed: boolean;
	count: number;
}

/** Count one hit for `key`; allowed while the window's count is at most `limit`. */
export async function hit(db: SqlRunner, key: string, limit: number, windowSeconds: number, now = Date.now()): Promise<HitResult> {
	const windowMs = windowSeconds * 1000;
	const row = await db
		.prepare(HIT_SQL)
		.bind(key, now, now - windowMs)
		.first<{ count: number }>();
	const count = Number(row?.count ?? limit + 1);
	return { allowed: count <= limit, count };
}

const CLEANUP_SQL = 'DELETE FROM rate_limits WHERE window_start <= ?1';

/** Remove windows that ended more than `olderThanSeconds` ago. */
export async function sweep(db: SqlRunner, olderThanSeconds: number, now = Date.now()): Promise<void> {
	await db
		.prepare(CLEANUP_SQL)
		.bind(now - olderThanSeconds * 1000)
		.first();
}

/** Keys are SHA-256 digests, so the table never holds email addresses or IPs. */
export async function limitKey(kind: string, value: string): Promise<string> {
	const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${kind}\u0000${value}`));
	const hex = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
	return `${kind}:${hex}`;
}

export const SIGN_IN_LIMITS = {
	/** Code sends + checks from one IP per window (checked before the per-address limits). */
	ip: { limit: 40, windowSeconds: 600 },
	/** Code emails requested from one IP per window (bounds email cost and inbox flooding). */
	sendIp: { limit: 10, windowSeconds: 600 },
	/** Codes emailed to one address per window. */
	send: { limit: 5, windowSeconds: 600 },
	/** Code checks for one address per window, across all of its challenges. */
	verify: { limit: 10, windowSeconds: 600 }
} as const;

/**
 * Rate-limit bucket for a client IP. IPv6 hosts usually control a whole /64, so they are
 * counted by that prefix; IPv4 (and IPv4-mapped IPv6) by the full address.
 */
export function ipBucket(ip: string | null | undefined): string {
	const raw = (ip ?? '').trim().toLowerCase();
	if (!raw) return 'unknown';
	if (!raw.includes(':')) return raw;
	const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/.exec(raw);
	if (mapped) return mapped[1];
	const [head, tail = ''] = raw.split('::');
	const left = head ? head.split(':') : [];
	const right = raw.includes('::') && tail ? tail.split(':') : [];
	const fill = raw.includes('::') ? Array(Math.max(0, 8 - left.length - right.length)).fill('0') : [];
	const groups = [...left, ...fill, ...right];
	if (groups.length !== 8 || groups.some((g) => !/^[0-9a-f]{1,4}$/.test(g))) return raw;
	return `${groups
		.slice(0, 4)
		.map((g) => g.replace(/^0+(?=.)/, ''))
		.join(':')}::/64`;
}

export function normalizeEmailKey(email: unknown): string | null {
	if (typeof email !== 'string') return null;
	const e = email.trim().toLowerCase();
	return e && e.length <= 320 ? e : null;
}
