import type { RequestHandler } from '@sveltejs/kit';
import { serveOAuth } from '#lib/server/oauth-route.ts';

/** /oauth/register, /oauth/authorize, /oauth/token and /oauth/revoke (see #lib/server/oauth.ts). */
export const GET: RequestHandler = (event) => serveOAuth(event);
export const POST: RequestHandler = (event) => serveOAuth(event);
