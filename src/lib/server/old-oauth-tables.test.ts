/**
 * Migration 0012 drops DearGather's pre-provider OAuth tables, which rolling back the DGR-5
 * release recreated empty, and refuses to drop them while they hold anything.
 */
import { describe, expect, it } from 'vitest';
import { migratedD1 } from './test-d1.ts';

const OLD_TABLES = ['oauth_clients', 'oauth_codes', 'oauth_grants'];

/** The tables as the rollback recreated them (migration 0007's definitions). */
async function recreateOldTables(d1: D1Database) {
	await d1.prepare('CREATE TABLE `oauth_clients` (`id` text PRIMARY KEY NOT NULL, `metadata` text NOT NULL, `created_at` integer NOT NULL)').run();
	await d1
		.prepare(
			'CREATE TABLE `oauth_codes` (`code_hash` text PRIMARY KEY NOT NULL, `client_id` text NOT NULL, `owner_id` text NOT NULL, `redirect_uri` text NOT NULL, `code_challenge` text NOT NULL, `client_name` text NOT NULL, `expires_at` integer NOT NULL)'
		)
		.run();
	await d1
		.prepare(
			'CREATE TABLE `oauth_grants` (`id` text PRIMARY KEY NOT NULL, `owner_id` text NOT NULL, `client_id` text NOT NULL, `client_name` text NOT NULL, `refresh_key_id` text NOT NULL, `access_key_id` text NOT NULL, `created_at` integer NOT NULL, `refreshed_at` integer NOT NULL)'
		)
		.run();
	await d1.prepare('CREATE INDEX `idx_oauth_grants_owner` ON `oauth_grants` (`owner_id`)').run();
}

async function remaining(d1: D1Database): Promise<string[]> {
	const { results } = await d1
		.prepare(`SELECT name FROM sqlite_master WHERE name IN (${OLD_TABLES.map(() => '?').join(', ')}) OR name LIKE 'old_oauth%' OR name = 'idx_oauth_grants_owner'`)
		.bind(...OLD_TABLES)
		.all<{ name: string }>();
	return results.map((row) => row.name).sort();
}

describe('migration 0012', () => {
	it('leaves no old OAuth tables on a database where 0011 already dropped them', async () => {
		expect(await remaining(await migratedD1())).toEqual([]);
	});

	it('drops the old OAuth tables when a rollback recreated them empty', async () => {
		const d1 = await migratedD1({ before: '0012', seed: recreateOldTables });
		expect(await remaining(d1)).toEqual([]);
	});

	it.each(OLD_TABLES)('refuses to drop the old tables while %s holds a row', async (table) => {
		const rows: Record<string, string> = {
			oauth_clients: "INSERT INTO oauth_clients VALUES ('test-client', '{}', 0)",
			oauth_codes: "INSERT INTO oauth_codes VALUES ('test-code-hash', 'test-client', 'test-host', 'http://localhost/cb', 'test-challenge', 'Test app', 0)",
			oauth_grants: "INSERT INTO oauth_grants VALUES ('test-grant', 'test-host', 'test-client', 'Test app', 'test-refresh', 'test-access', 0, 0)"
		};
		let seeded: D1Database | undefined;
		const migrate = migratedD1({
			before: '0012',
			async seed(d1) {
				seeded = d1;
				await recreateOldTables(d1);
				await d1.prepare(rows[table]).run();
			}
		});
		await expect(migrate).rejects.toThrow(/old_oauth_tables_empty/);
		// Nothing was dropped: the old tables, their index and the row are still there. (D1 also rolls the whole file
		// back, scratch table included; this harness runs migrations without a transaction, so it can't show that.)
		expect((await remaining(seeded!)).filter((name) => name !== 'old_oauth_tables_check')).toEqual(['idx_oauth_grants_owner', ...OLD_TABLES]);
		const { results } = await seeded!.prepare(`SELECT count(*) AS n FROM ${table}`).all<{ n: number }>();
		expect(results[0].n).toBe(1);
	});
});
