// Test-only helper (imported by *.test.ts files only).
/**
 * D1-shaped adapter over node:sqlite with every migration applied. With `pause`, `seed` runs just
 * before the first migration whose file name starts with `pause.before`, to seed data as an
 * older schema held it (e.g. to test a cutover migration).
 */
export async function migratedD1(pause?: { before: string; seed: (d1: D1Database) => Promise<void> }): Promise<D1Database> {
	const sqliteModule: string = 'node:sqlite';
	const { DatabaseSync } = (await import(/* @vite-ignore */ sqliteModule)) as {
		DatabaseSync: new (path: string) => {
			exec(sql: string): void;
			prepare(sql: string): {
				get(...v: unknown[]): unknown;
				all(...v: unknown[]): unknown[];
				run(...v: unknown[]): unknown;
				setReturnArrays?(on: boolean): void;
			};
		};
	};
	const fsModule: string = 'node:fs';
	const { readdirSync, readFileSync } = (await import(/* @vite-ignore */ fsModule)) as {
		readdirSync(path: string): string[];
		readFileSync(path: string, encoding: 'utf8'): string;
	};
	const sqlite = new DatabaseSync(':memory:');
	// D1 enforces foreign keys; SQLite needs it switched on.
	sqlite.exec('PRAGMA foreign_keys = ON');
	const migrations = readdirSync('migrations').filter((f) => f.endsWith('.sql')).sort();
	const bound = (sql: string, values: unknown[]) => {
		// D1 binds numbered placeholders positionally. Early Node 22 SQLite
		// releases accept those placeholders only as named parameters.
		const numbered = sql.match(/\?[1-9]\d*/g);
		const bindings = numbered && values.length
			? [Object.fromEntries(numbered.map((name) => [name, values[Number(name.slice(1)) - 1]]))]
			: values;
		const execute = () => ({ results: sqlite.prepare(sql).all(...bindings) });
		return {
			execute,
			first: async () => sqlite.prepare(sql).get(...bindings) ?? null,
			all: async () => execute(),
			run: async () => ({ meta: sqlite.prepare(sql).run(...bindings) }),
			raw: async () => {
				const stmt = sqlite.prepare(sql);
				stmt.setReturnArrays?.(true);
				return stmt.all(...bindings);
			}
		};
	};
	const d1 = {
		prepare: (sql: string) => ({ bind: (...v: unknown[]) => bound(sql, v), ...bound(sql, []) }),
		batch: async (statements: ReturnType<typeof bound>[]) => {
			sqlite.exec('BEGIN');
			try {
				const results = statements.map((statement) => statement.execute());
				sqlite.exec('COMMIT');
				return results;
			} catch (error) {
				sqlite.exec('ROLLBACK');
				throw error;
			}
		}
	} as unknown as D1Database;
	let seeded = false;
	for (const f of migrations) {
		if (pause && !seeded && f.startsWith(pause.before)) {
			seeded = true;
			await pause.seed(d1);
		}
		sqlite.exec(readFileSync(`migrations/${f}`, 'utf8').replaceAll('--> statement-breakpoint', ''));
	}
	return d1;
}
