import { defineConfig } from 'drizzle-kit';

// Migrations are generated here and applied with `wrangler d1 migrations apply`.
export default defineConfig({
	schema: ['./src/lib/server/db/generated/authfn-schema.ts', './src/lib/server/db/app-schema.ts'],
	out: './migrations',
	dialect: 'sqlite'
});
