import { checkTemplate, type Template } from './format.ts';
import { CATALOGUE_IDS } from './ids.ts';

/** Every data file in this folder and its subfolders, as text, read at build time. */
const FILES = import.meta.glob<string>('./**/*.json', { query: '?raw', import: 'default', eager: true });

/** The templates in this folder, whatever their status. Throws when a file breaks a rule; a test loads them all. */
export function loadTemplates(files: Record<string, string> = FILES, ids: readonly string[] = CATALOGUE_IDS): Template[] {
	const templates = new Map<string, Template>();
	for (const [path, source] of Object.entries(files)) {
		const result = checkTemplate(source);
		if (!result.ok) {
			throw new Error(`${path}: ${result.problems.map((p) => `${p.field}: ${p.message}`).join('; ')}`);
		}
		const { id } = result.template;
		if (!path.endsWith(`/${id}.json`)) throw new Error(`${path}: id: the file must be named ${id}.json`);
		if (!ids.includes(id)) throw new Error(`${path}: id: add '${id}' to ids.ts`);
		if (templates.has(id)) throw new Error(`${path}: id: '${id}' is used twice`);
		templates.set(id, result.template);
	}
	const missing = ids.filter((id) => !templates.has(id));
	if (missing.length) throw new Error(`Templates are retired, never removed or renamed. Missing: ${missing.join(', ')}`);
	return [...templates.values()];
}

/** The templates a host can choose from: `ready` ones, plus drafts on a local preview. */
export function offeredTemplates(templates: Template[], { drafts = false } = {}): Template[] {
	return templates.filter((t) => t.status === 'ready' || (drafts && t.status === 'draft'));
}
