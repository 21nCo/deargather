import { error, json, type RequestHandler } from '@sveltejs/kit';
import { z } from 'zod';
import { designSchema, invitationContentSchema } from '#lib/invitation/schema.ts';
import { draftBytes, MAX_DRAFT_BYTES, saveDraft } from '#lib/server/invitations.ts';

const titleSchema = z.string().trim().min(1, 'Give the invitation a title').max(120, 'Keep the title under 120 characters');

const bodySchema = z.object({
	title: z.string().max(2000),
	content: z.unknown(),
	design: z.unknown(),
	/** The draft version the editor started from (ISO timestamp). */
	baseUpdatedAt: z.iso.datetime(),
	/** Random id for this save, so the editor can recognise its own write after a lost response. */
	saveId: z.string().regex(/^[A-Za-z0-9.-]{8,80}$/)
});

/** The request also carries the version and save id, so it may be a little larger than the draft. */
const MAX_BODY_BYTES = MAX_DRAFT_BYTES + 4 * 1024;

type Issue = { path: (string | number)[]; message: string };
const toIssues = (issues: z.core.$ZodIssue[], prefix: (string | number)[] = []): Issue[] =>
	issues.map((i) => ({
		path: [...prefix, ...i.path.map((p) => (typeof p === 'symbol' ? String(p) : p))],
		message: i.message
	}));

/** Autosave the working draft. JSON only; owner-scoped; version-checked. */
export const PUT: RequestHandler = async ({ request, params, locals, url }) => {
	// Same-origin only (JSON bodies already need a CORS preflight, which this route never grants).
	const origin = request.headers.get('origin');
	if (origin && origin !== url.origin) error(403, 'Cross-site request');
	if (!request.headers.get('content-type')?.startsWith('application/json')) error(415, 'Expected JSON');
	if (Number(request.headers.get('content-length') ?? 0) > MAX_BODY_BYTES) error(413, 'Invitation is too large');
	if (!locals.db) error(503, 'Storage is unavailable');

	const session = await locals.getSession();
	if (!session || session.type !== 'session') error(401, 'Sign in again');

	const bytes = new Uint8Array(await request.arrayBuffer());
	if (bytes.byteLength > MAX_BODY_BYTES) error(413, 'Invitation is too large');
	let parsedJson: unknown;
	try {
		parsedJson = JSON.parse(new TextDecoder().decode(bytes));
	} catch {
		error(400, 'Invalid JSON');
	}
	const body = bodySchema.safeParse(parsedJson);
	if (!body.success) error(400, 'Invalid request');

	// Everything the host can fix in the editor is reported as a 422 with field paths.
	const title = titleSchema.safeParse(body.data.title);
	const content = invitationContentSchema.safeParse(body.data.content);
	const design = designSchema.safeParse(body.data.design);
	if (!title.success || !content.success || !design.success) {
		const issues = [
			...(title.success ? [] : toIssues(title.error.issues, ['title'])),
			...(content.success ? [] : toIssues(content.error.issues)),
			...(design.success ? [] : toIssues(design.error.issues, ['design']))
		].slice(0, 20);
		return json({ ok: false, error: 'invalid', issues }, { status: 422 });
	}

	if (draftBytes({ title: title.data, content: content.data, design: design.data }) > MAX_DRAFT_BYTES) error(413, 'Invitation is too large');

	const result = await saveDraft(
		locals.db,
		params.id!,
		session.actorId,
		{ title: title.data, content: content.data, design: design.data, saveId: body.data.saveId },
		new Date(body.data.baseUpdatedAt)
	);
	if (!result.ok && result.reason === 'not_found') error(404, 'Invitation not found');
	if (!result.ok) {
		// lastSaveId tells the editor whether the newer version is one of its own saves.
		return json(
			{ ok: false, error: 'conflict', updatedAt: result.updatedAt.toISOString(), lastSaveId: result.lastSaveId },
			{ status: 409 }
		);
	}
	return json({ ok: true, updatedAt: result.updatedAt.toISOString() });
};
