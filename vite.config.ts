import tailwindcss from '@tailwindcss/vite';
import adapter from '@sveltejs/adapter-cloudflare';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';

export default defineConfig({
	define: {
		// security.txt (RFC 9116) expires one year after the build that serves it.
		__SECURITY_TXT_EXPIRES__: JSON.stringify(`${new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString().slice(0, 19)}Z`)
	},
	plugins: [
		tailwindcss(),
		sveltekit({
			compilerOptions: {
				// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},
			adapter: adapter(),
			// Checked in src/hooks.server.ts instead, which exempts the OAuth token endpoints.
			csrf: { trustedOrigins: ['*'] }
		})
	]
});
