import type { RequestHandler } from '@sveltejs/kit';
import { serveAuthorizationServerMetadata } from '#lib/server/oauth-route.ts';

/** RFC 8414 metadata for the issuer (this origin), served by the AuthFn OAuth provider. */
export const GET: RequestHandler = (event) => serveAuthorizationServerMetadata(event);
