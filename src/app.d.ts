import type { AuthFnSession } from 'authfn';
import type { AuthFnServer } from 'authfn';
import type { Db } from '#lib/server/db/client.ts';

declare global {
	/** ISO 8601 time one year after the build (vite.config.ts), for security.txt. */
	const __SECURITY_TXT_EXPIRES__: string;

	namespace App {
		interface Locals {
			/** Undefined only when the platform bindings are missing (e.g. prerendering). */
			auth?: AuthFnServer;
			db?: Db;
			/** Lazily resolves the signed-in host (cookie session); memoised per request. */
			getSession(): Promise<AuthFnSession | null>;
		}
	}
}

export {};
