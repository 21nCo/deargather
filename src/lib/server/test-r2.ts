// Test-only helper (imported by *.test.ts files only).

interface Stored {
	bytes: Uint8Array;
	customMetadata?: Record<string, string>;
	contentType?: string;
	uploaded: Date;
}

async function toBytes(value: unknown): Promise<Uint8Array> {
	if (value instanceof Uint8Array) return value.slice();
	if (typeof value === 'string') return new TextEncoder().encode(value);
	if (value instanceof ArrayBuffer) return new Uint8Array(value.slice(0));
	if (value instanceof ReadableStream) return new Uint8Array(await new Response(value).arrayBuffer());
	throw new Error('unsupported body');
}

/**
 * An in-memory R2 bucket with the binding methods DearGather and @superfunctions/storage-r2 use.
 * `fail(op, key)` makes the next matching call throw once, to test interrupted operations.
 */
export function memoryBucket() {
	const objects = new Map<string, Stored>();
	const failures: Array<{ op: string; match: (key: string) => boolean }> = [];
	const hooks: Array<{ match: (key: string) => boolean; run: () => Promise<void> }> = [];
	const maybeFail = (op: string, key: string) => {
		const i = failures.findIndex((f) => f.op === op && f.match(key));
		if (i >= 0) {
			failures.splice(i, 1);
			throw new Error(`injected ${op} failure for ${key}`);
		}
	};
	const meta = (key: string, o: Stored) => ({
		key,
		size: o.bytes.byteLength,
		uploaded: o.uploaded,
		httpEtag: `"${key}"`,
		etag: key,
		customMetadata: o.customMetadata,
		httpMetadata: { contentType: o.contentType }
	});
	const bucket = {
		async head(key: string) {
			const o = objects.get(key);
			return o ? meta(key, o) : null;
		},
		async get(key: string) {
			maybeFail('get', key);
			const o = objects.get(key);
			if (!o) return null;
			return { ...meta(key, o), body: new Response(o.bytes.slice()).body! };
		},
		async put(key: string, value: unknown, options?: { customMetadata?: Record<string, string>; httpMetadata?: { contentType?: string } }) {
			maybeFail('put', key);
			const hook = hooks.findIndex((h) => h.match(key));
			if (hook >= 0) await hooks.splice(hook, 1)[0].run();
			const stored = { bytes: await toBytes(value), customMetadata: options?.customMetadata, contentType: options?.httpMetadata?.contentType, uploaded: new Date() };
			objects.set(key, stored);
			return meta(key, stored);
		},
		async delete(keys: string | string[]) {
			for (const key of Array.isArray(keys) ? keys : [keys]) {
				maybeFail('delete', key);
				objects.delete(key);
			}
		},
		async list(options: { prefix?: string; cursor?: string; startAfter?: string; limit?: number } = {}) {
			const limit = options.limit ?? 1000;
			const after = options.cursor ?? options.startAfter ?? '';
			const keys = [...objects.keys()].filter((k) => k.startsWith(options.prefix ?? '') && k > after).sort();
			const page = keys.slice(0, limit);
			const truncated = keys.length > limit;
			return { objects: page.map((k) => meta(k, objects.get(k)!)), truncated, cursor: truncated ? page.at(-1) : undefined, delimitedPrefixes: [] };
		},
		async createMultipartUpload(key: string, options?: { httpMetadata?: { contentType?: string } }) {
			const parts = new Map<number, Uint8Array>();
			return {
				async uploadPart(partNumber: number, value: Uint8Array) {
					parts.set(partNumber, value.slice());
					return { partNumber, etag: String(partNumber) };
				},
				async complete(list: Array<{ partNumber: number }>) {
					const chunks = list.map((p) => parts.get(p.partNumber)!);
					const bytes = new Uint8Array(chunks.reduce((n, c) => n + c.byteLength, 0));
					let offset = 0;
					for (const c of chunks) {
						bytes.set(c, offset);
						offset += c.byteLength;
					}
					await bucket.put(key, bytes, options);
				},
				async abort() {}
			};
		}
	};
	return {
		bucket: bucket as unknown as R2Bucket,
		objects,
		fail(op: 'get' | 'put' | 'delete', match: (key: string) => boolean) {
			failures.push({ op, match });
		},
		/** Run `run` once, just before the next matching put (to interleave another request). */
		beforePut(match: (key: string) => boolean, run: () => Promise<void>) {
			hooks.push({ match, run });
		},
		keys: (prefix = '') => [...objects.keys()].filter((k) => k.startsWith(prefix)).sort(),
		text: (key: string) => new TextDecoder().decode(objects.get(key)!.bytes)
	};
}
