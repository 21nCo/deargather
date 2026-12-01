export interface CountdownParts {
	days: number;
	hours: number;
	minutes: number;
	seconds: number;
	done: boolean;
}

export function splitDuration(ms: number): CountdownParts {
	if (ms <= 0) return { days: 0, hours: 0, minutes: 0, seconds: 0, done: true };
	const s = Math.floor(ms / 1000);
	return {
		days: Math.floor(s / 86400),
		hours: Math.floor((s % 86400) / 3600),
		minutes: Math.floor((s % 3600) / 60),
		seconds: s % 60,
		done: false
	};
}

/**
 * Live countdown. `parts` is null until mounted so server and client markup match.
 * Must be called during component initialisation.
 */
export function useCountdown(target: () => Date) {
	let now = $state<number | null>(null);
	$effect(() => {
		now = Date.now();
		const id = setInterval(() => (now = Date.now()), 1000);
		return () => clearInterval(id);
	});
	return {
		/** Current time, or null before mount. */
		get now(): Date | null {
			return now == null ? null : new Date(now);
		},
		get parts(): CountdownParts | null {
			return now == null ? null : splitDuration(target().getTime() - now);
		}
	};
}
