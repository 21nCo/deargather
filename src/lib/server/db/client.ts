import { drizzle, type DrizzleD1Database } from 'drizzle-orm/d1';
import * as schema from './schema.ts';

export type Db = DrizzleD1Database<typeof schema>;

const cache = new WeakMap<D1Database, Db>();

/** One Drizzle client per D1 binding (bindings are stable for the life of an isolate). */
export function getDb(d1: D1Database): Db {
	let db = cache.get(d1);
	if (!db) {
		db = drizzle(d1, { schema });
		cache.set(d1, db);
	}
	return db;
}
