import type { RequestHandler } from '@sveltejs/kit';
import { serveLegacyOAuth } from '#lib/server/oauth-route.ts';

/** /oauth/register, /oauth/authorize, /oauth/token and /oauth/revoke: answered by the provider under /auth/oauth. */
export const GET: RequestHandler = (event) => serveLegacyOAuth(event);
export const POST: RequestHandler = (event) => serveLegacyOAuth(event);
