import { describe, expect, it } from 'vitest';

const DEV_ACCOUNT = 'c801efc2879825babdb9b2534199c4dd'; // 21n-dev
const PRODUCTION_ACCOUNT = '1befb9044360e6ea040ea5038f8ddb5a'; // 21n

interface WorkerEnv {
	name: string;
	account_id: string;
	routes?: { pattern: string; custom_domain?: boolean }[];
	vars: Record<string, string>;
	d1_databases: { binding: string; database_name: string; database_id: string }[];
	r2_buckets: { binding: string; bucket_name: string }[];
	kv_namespaces: { binding: string; id: string }[];
	send_email?: { name: string; allowed_sender_addresses: string[] }[];
}

async function wranglerConfig(): Promise<WorkerEnv & { env: Record<string, WorkerEnv> }> {
	const fsModule: string = 'node:fs';
	const { readFileSync } = (await import(/* @vite-ignore */ fsModule)) as { readFileSync(p: string, e: 'utf8'): string };
	// JSONC: drop whole-line and trailing `//` comments (none of the values contain "//" after a space).
	const json = readFileSync('wrangler.jsonc', 'utf8')
		.split('\n')
		.map((line) => line.replace(/(^|\s)\/\/.*$/, ''))
		.join('\n')
		.replace(/,(\s*[}\]])/g, '$1');
	return JSON.parse(json);
}

describe('deploy environments', () => {
	it('keeps production on the 21n account with its own resources', async () => {
		const config = await wranglerConfig();
		const dev = config.env.dev;
		const prod = config.env.production;

		// A bare `wrangler` command and the dev environment stay on 21n-dev.
		expect(config.account_id).toBe(DEV_ACCOUNT);
		expect(dev.account_id).toBe(DEV_ACCOUNT);
		expect(prod.account_id).toBe(PRODUCTION_ACCOUNT);
		expect(prod.name).toBe('deargather');
		expect(dev.name).toBe('deargather-dev');

		// Nothing in production points at a dev resource.
		const ids = (e: WorkerEnv) => [
			...e.d1_databases.map((d) => d.database_id),
			...e.d1_databases.map((d) => d.database_name),
			...e.r2_buckets.map((b) => b.bucket_name),
			...e.kv_namespaces.map((k) => k.id)
		];
		expect(ids(prod).filter((id) => ids(dev).includes(id))).toEqual([]);
		expect(prod.vars.TURNSTILE_SITE_KEY).not.toBe(dev.vars.TURNSTILE_SITE_KEY);

		// The same bindings and vars, so code never sees a missing one.
		const shape = (e: WorkerEnv) => ({
			vars: Object.keys(e.vars).sort(),
			d1: e.d1_databases.map((d) => d.binding),
			r2: e.r2_buckets.map((b) => b.binding),
			kv: e.kv_namespaces.map((k) => k.binding),
			email: e.send_email?.map((s) => s.name)
		});
		expect(shape(prod)).toEqual(shape(dev));

		expect(prod.vars.PUBLIC_ORIGIN).toBe('https://deargather.co');
		expect(prod.vars.READ_ONLY).toBe('');
		expect(dev.vars.READ_ONLY).toBe('');
		const sender = /<([^>]+)>/.exec(prod.vars.MAIL_FROM)?.[1];
		expect(prod.send_email?.[0].allowed_sender_addresses).toEqual([sender]);
		expect(prod.routes?.map((r) => r.pattern).sort()).toEqual(['deargather.co', 'www.deargather.co']);
	});
});
