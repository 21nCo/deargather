const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Keys that would reach an object's prototype if assigned; patches may not use them. */
const UNSAFE = new Set(['__proto__', 'constructor', 'prototype']);

export class PatchError extends Error {}

/**
 * JSON Merge Patch (RFC 7386): objects merge key by key, `null` removes a key, anything else
 * (arrays included) replaces. Returns a new value; the target is not changed.
 */
export function mergePatch(target: unknown, patch: unknown): unknown {
	if (!isObject(patch)) return patch;
	const result: Record<string, unknown> = isObject(target) ? { ...target } : {};
	for (const [key, value] of Object.entries(patch)) {
		if (UNSAFE.has(key)) throw new PatchError(`"${key}" can't be used as a key`);
		if (value === null) delete result[key];
		else Object.defineProperty(result, key, { value: mergePatch(result[key], value), enumerable: true, writable: true, configurable: true });
	}
	return result;
}
