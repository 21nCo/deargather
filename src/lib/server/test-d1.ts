// Test-only helper (imported by *.test.ts files only).
/** D1-shaped adapter over node:sqlite with every migration applied. */
export async function migratedD1(): Promise<D1Database> {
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
	for (const f of readdirSync('migrations').filter((f) => f.endsWith('.sql')).sort()) {
		sqlite.exec(readFileSync(`migrations/${f}`, 'utf8').replaceAll('--> statement-breakpoint', ''));
	}
	const bound = (sql: string, v: unknown[]) => {
		const execute = () => ({ results: sqlite.prepare(sql).all(...v) });
		return {
			execute,
			first: async () => sqlite.prepare(sql).get(...v) ?? null,
			all: async () => execute(),
			run: async () => ({ meta: sqlite.prepare(sql).run(...v) }),
			raw: async () => {
				const stmt = sqlite.prepare(sql);
				stmt.setReturnArrays?.(true);
				return stmt.all(...v);
			}
		};
	};
	return {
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
}
