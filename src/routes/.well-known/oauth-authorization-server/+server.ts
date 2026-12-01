import type { RequestHandler } from '@sveltejs/kit';
import { serveOAuth } from '#lib/server/oauth-route.ts';

/** RFC 8414 metadata, served by the same handler as the /oauth endpoints. */
export const GET: RequestHandler = (event) => serveOAuth(event);
