// The deployed Worker: SvelteKit's built handler (`pnpm build` writes .svelte-kit/cloudflare/_worker.js), unchanged,
// plus `scheduled()` for the retention runs (src/lib/server/retention-jobs.ts). env.dev and env.production in
// wrangler.jsonc use this file as `main`; the top-level `main` stays the adapter's output, where the adapter writes it.
import app from '../.svelte-kit/cloudflare/_worker.js';
import { scheduled } from '../src/lib/server/retention-jobs.ts';

export default { ...app, scheduled };
