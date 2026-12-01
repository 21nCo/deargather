import type { Handle } from '@sveltejs/kit/hooks';
import type { AuthFnSession } from 'authfn';
import { getAuth } from '#lib/server/auth.ts';
import { getDb } from '#lib/server/db/client.ts';
import { isCrossSiteForm } from '#lib/server/csrf.ts';
import { aliasRedirect } from '#lib/server/hosts.ts';
import { readOnlyResponse } from '#lib/server/read-only.ts';
import { env } from 'cloudflare:workers';

export const handle: Handle = async ({ event, resolve }) => {
	// Old or extra domains send everyone to the main one, so sessions and links live on one host.
	const target = aliasRedirect(event.url, env?.ALIAS_HOSTS, env?.PUBLIC_ORIGIN);
	if (target) return new Response(null, { status: 308, headers: { location: target } });

	// While the data moves to another database, requests that could change it are turned away.
	const paused = readOnlyResponse(event.request, env?.READ_ONLY);
	if (paused) return paused;

	// Guest contact details are available to browser sessions only. Hide this route
	// from bearer clients before processing a form (including ones without an Origin).
	if (event.route.id === '/dashboard/[id]/guests' && event.request.headers.has('authorization')) {
		return new Response('Not found', { status: 404 });
	}

	if (isCrossSiteForm(event.request, event.url)) {
		const message = `Cross-site ${event.request.method} form submissions are forbidden`;
		return event.request.headers.get('accept') === 'application/json'
			? Response.json({ message }, { status: 403 })
			: new Response(message, { status: 403, headers: { 'content-type': 'text/plain' } });
	}

	if (env?.DB) {
		event.locals.db = getDb(env.DB);
		event.locals.auth = getAuth(env);
	}

	let session: Promise<AuthFnSession | null> | undefined;
	event.locals.getSession = () => {
		session ??= event.locals.auth
			? event.locals.auth.provider.authenticate(event.request).catch(() => null)
			: Promise.resolve(null);
		return session;
	};

	return resolve(event);
};
