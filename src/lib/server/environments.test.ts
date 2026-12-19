import { describe, expect, it } from 'vitest';
import { TEST_SITE_KEY } from '#lib/server/turnstile.ts';

const DEV_ACCOUNT = 'c801efc2879825babdb9b2534199c4dd'; // 21n-dev
const PRODUCTION_ACCOUNT = '1befb9044360e6ea040ea5038f8ddb5a'; // 21n

interface WorkerEnv {
	name: string;
	account_id: string;
	main?: string;
	triggers?: { crons: string[] };
	routes?: { pattern: string; custom_domain?: boolean }[];
	vars: Record<string, string>;
	d1_databases: { binding: string; database_name: string; database_id: string }[];
	r2_buckets: { binding: string; bucket_name: string }[];
	kv_namespaces: { binding: string; id: string }[];
	send_email?: { name: string; allowed_sender_addresses: string[] }[];
}

// Node built-ins, loaded at run time so the app's type checking doesn't need Node's types.
interface NodeFs {
	readFileSync(p: string, e: 'utf8'): string;
	writeFileSync(p: string, data: string): void;
	mkdtempSync(prefix: string): string;
	rmSync(p: string, o: { recursive: boolean; force: boolean }): void;
}
const load = async <T>(name: string): Promise<T> => (await import(/* @vite-ignore */ name)) as T;
const fs = () => load<NodeFs>('node:fs');

async function wranglerConfig(): Promise<WorkerEnv & { env: Record<string, WorkerEnv> }> {
	const { readFileSync } = await fs();
	// JSONC: drop whole-line and trailing `//` comments (none of the values contain "//" after a space).
	const json = readFileSync('wrangler.jsonc', 'utf8')
		.split('\n')
		.map((line) => line.replace(/(^|\s)\/\/.*$/, ''))
		.join('\n')
		.replace(/,(\s*[}\]])/g, '$1');
	return JSON.parse(json);
}

type Route = string | { pattern: string; custom_domain?: boolean; zone_name?: string };
interface EffectiveEnv {
	name?: string;
	routes?: Route[];
	route?: Route;
	vars: Record<string, string>;
}

/** scripts/dev-hosts.mjs: the check `pnpm deploy:dev` runs before deploying dev. */
interface DevHosts {
	readEnv(configPath: string, env: string): EffectiveEnv;
	productionHostsInDev(dev: EffectiveEnv, prod: EffectiveEnv): string[];
}
const devHosts = () => load<DevHosts>(new URL('../../../scripts/dev-hosts.mjs', import.meta.url).href);

/** Problems the check finds in a wrangler.jsonc with this text. */
async function checkConfigText(text: string): Promise<string[]> {
	const { mkdtempSync, writeFileSync, rmSync } = await fs();
	const { tmpdir } = await load<{ tmpdir(): string }>('node:os');
	const dir = mkdtempSync(`${tmpdir()}/deargather-dev-hosts-`);
	try {
		writeFileSync(`${dir}/wrangler.jsonc`, text);
		const { readEnv, productionHostsInDev } = await devHosts();
		return productionHostsInDev(readEnv(`${dir}/wrangler.jsonc`, 'dev'), readEnv(`${dir}/wrangler.jsonc`, 'production'));
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}

const PRODUCTION_BLOCK = `"production": {
	"name": "deargather",
	"routes": [{ "pattern": "deargather.co", "custom_domain": true }, { "pattern": "www.deargather.co", "custom_domain": true }],
	"vars": { "PUBLIC_ORIGIN": "https://deargather.co", "ALIAS_HOSTS": "www.deargather.co" }
}`;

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
		// Dev uses Cloudflare's always-pass test key so automated browsers can reply; production never does.
		expect(dev.vars.TURNSTILE_SITE_KEY).toBe(TEST_SITE_KEY);
		expect(prod.vars.TURNSTILE_SITE_KEY).not.toBe(TEST_SITE_KEY);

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

	it('deploys dev and production with the scheduled entry and the same retention triggers', async () => {
		const config = await wranglerConfig();
		// The adapter writes its build to the top-level `main`; the deployed entry wraps it.
		expect(config.main).toBe('.svelte-kit/cloudflare/_worker.js');
		for (const env of [config.env.dev, config.env.production]) {
			expect(env.main).toBe('worker/entry.js');
			// A run starts once a day, off the hour (UTC; START_CRON in retention-jobs.ts); its passes run every 10 minutes.
			expect(env.triggers).toEqual({ crons: ['17 3 * * *', '*/10 * * * *'] });
		}
	});

	it('keeps dev on deargather.21n.dev only, never a production host', async () => {
		const { readEnv, productionHostsInDev } = await devHosts();
		const dev = readEnv('wrangler.jsonc', 'dev');
		expect(dev.name).toBe('deargather-dev');
		expect(dev.routes).toEqual([{ pattern: 'deargather.21n.dev', custom_domain: true }]);
		expect(dev.route).toBeUndefined();
		expect(dev.vars.PUBLIC_ORIGIN).toBe('https://deargather.21n.dev');
		expect(dev.vars.ALIAS_HOSTS).toBe('');
		expect(productionHostsInDev(dev, readEnv('wrangler.jsonc', 'production'))).toEqual([]);
	});

	it('refuses a dev environment that could serve a production host', async () => {
		const { readEnv, productionHostsInDev } = await devHosts();
		const prod = readEnv('wrangler.jsonc', 'production');
		const devVars = { PUBLIC_ORIGIN: 'https://deargather.21n.dev', ALIAS_HOSTS: '' };
		const refused = (dev: Partial<EffectiveEnv>) => productionHostsInDev({ vars: devVars, ...dev }, prod).length > 0;

		expect(refused({ routes: [{ pattern: 'deargather.co', custom_domain: true }] })).toBe(true);
		expect(refused({ routes: [{ pattern: 'WWW.deargather.co.', custom_domain: true }] })).toBe(true);
		expect(refused({ routes: ['deargather.co/*'] })).toBe(true);
		expect(refused({ route: 'https://deargather.co/*' })).toBe(true);
		expect(refused({ route: { pattern: '*deargather.co/*', zone_name: 'deargather.co' } })).toBe(true);
		expect(refused({ routes: [{ pattern: '*.deargather.co/*' }] })).toBe(true);
		expect(refused({ routes: [{ pattern: 'preview.deargather.co', custom_domain: true }] })).toBe(true);
		expect(refused({ routes: [{ pattern: '*/*' }] })).toBe(true);
		expect(refused({ vars: { ...devVars, PUBLIC_ORIGIN: 'https://deargather.co' } })).toBe(true);
		expect(refused({ vars: { ...devVars, PUBLIC_ORIGIN: 'https://%64eargather.co' } })).toBe(true);
		expect(refused({ vars: { ...devVars, ALIAS_HOSTS: 'deargather.21n.dev, WWW.deargather.co' } })).toBe(true);

		expect(refused({ routes: [{ pattern: 'deargather.21n.dev', custom_domain: true }] })).toBe(false);
		expect(refused({ routes: [{ pattern: 'deargather.21n.dev/*' }, 'other.21n.dev/*'] })).toBe(false);
		expect(refused({ routes: [] })).toBe(false);
		// Wrangler deploys `routes` when it is set and ignores `route` then, as the check does.
		expect(refused({ routes: [{ pattern: 'deargather.21n.dev', custom_domain: true }], route: 'deargather.co/*' })).toBe(false);
		expect(refused({ routes: [], route: 'deargather.co/*' })).toBe(false);
		expect(refused({ route: 'deargather.co/*' })).toBe(true);

		// Production hosts must be exact; a wildcard there fails the check instead of passing it.
		const wildProd = { ...prod, routes: [{ pattern: '*.deargather.co/*' }] };
		expect(() => productionHostsInDev({ vars: devVars, routes: [] }, wildProd)).toThrow(/wildcard/);
	});

	it('reads each environment as wrangler deploy does', async () => {
		// env.dev without routes inherits the top-level ones.
		const inherited = `{
			"name": "deargather",
			"routes": [{ "pattern": "deargather.co", "custom_domain": true }],
			"env": {
				"dev": { "name": "deargather-dev", "vars": { "PUBLIC_ORIGIN": "https://deargather.21n.dev", "ALIAS_HOSTS": "" } },
				${PRODUCTION_BLOCK}
			}
		}`;
		expect(await checkConfigText(inherited)).not.toEqual([]);

		// A comment ended by a bare carriage return doesn't hide the route after it.
		const carriageReturn = `{
			"name": "deargather",
			"env": {
				"dev": {
					"name": "deargather-dev", // a comment\r"routes": [{ "pattern": "deargather.co", "custom_domain": true }],
					"vars": { "PUBLIC_ORIGIN": "https://deargather.21n.dev", "ALIAS_HOSTS": "" }
				},
				${PRODUCTION_BLOCK}
			}
		}`;
		expect(await checkConfigText(carriageReturn)).not.toEqual([]);

		const clean = `{
			"name": "deargather",
			"env": {
				"dev": {
					"name": "deargather-dev",
					"routes": [{ "pattern": "deargather.21n.dev", "custom_domain": true }],
					"vars": { "PUBLIC_ORIGIN": "https://deargather.21n.dev", "ALIAS_HOSTS": "" }
				},
				${PRODUCTION_BLOCK}
			}
		}`;
		expect(await checkConfigText(clean)).toEqual([]);
	});

	it('refuses extra arguments to the dev deploy', async () => {
		const { spawnSync } = await load<{
			spawnSync(cmd: string, args: string[], o: { encoding: 'utf8' }): { status: number | null; stderr: string };
		}>('node:child_process');
		const { execPath } = await load<{ execPath: string }>('node:process');
		const { fileURLToPath } = await load<{ fileURLToPath(u: URL): string }>('node:url');
		const script = fileURLToPath(new URL('../../../scripts/check-dev-hosts.mjs', import.meta.url));
		const extra = spawnSync(execPath, [script, '--deploy', '--route', 'deargather.co/*'], { encoding: 'utf8' });
		expect(extra.status).toBe(1);
		expect(extra.stderr).toMatch(/unexpected arguments/);
		const checkOnly = spawnSync(execPath, [script], { encoding: 'utf8' });
		expect(checkOnly.status).toBe(0);
	});
});
