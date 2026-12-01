import { error, redirect } from '@sveltejs/kit';
import type { AuthFnSession } from 'authfn';
import type { Db } from './db/client.ts';

export interface Host {
	id: string;
	email: string | null;
	db: Db;
}

/** Require a signed-in host; otherwise send them to sign in and back. */
export async function requireHost(event: { locals: App.Locals; url: URL }): Promise<Host> {
	const { locals, url } = event;
	if (!locals.db) error(503, 'Storage is unavailable');
	const session: AuthFnSession | null = await locals.getSession();
	if (!session || session.type !== 'session') {
		redirect(303, `/login?next=${encodeURIComponent(url.pathname + url.search)}`);
	}
	return { id: session.actorId, email: session.subject.email ?? null, db: locals.db };
}
