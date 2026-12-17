// The deployed Worker: SvelteKit's built handler (`pnpm build` writes .svelte-kit/cloudflare/_worker.js), unchanged,
// plus `scheduled()` for the daily retention run (src/lib/server/scheduled.ts). env.dev and env.production in
// wrangler.jsonc use this file as `main`; the top-level `main` stays the adapter's output, where the adapter writes it.
import app from '../.svelte-kit/cloudflare/_worker.js';
import { scheduled } from '../src/lib/server/scheduled.ts';

export default { ...app, scheduled };
