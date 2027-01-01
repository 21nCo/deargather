import { readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { designSchema, EVENT_KINDS, INVOCATIONS, invitationContentSchema, TEMPLATE_IDS } from '#lib/invitation/schema.ts';
import { TEMPLATES } from '../registry.ts';
import { checkTemplate, MAX_TEMPLATE_BYTES } from './format.ts';
import { loadTemplates, offeredTemplates } from './loader.ts';

type Json = Record<string, any>;

/** A template that uses every field. */
const template = (): Json => ({
	id: 'garden-evening',
	version: 1,
	name: 'Garden evening',
	occasions: ['wedding', 'engagement'],
	tradition: 'interfaith',
	styles: ['floral', 'soft'],
	languages: ['en', 'hi'],
	design: {
		template: 'floral',
		palette: 'blush',
		animations: 'subtle',
		theme: {
			colors: { background: '#f6f1e7', text: '#2b2118', accent: '#1f5f5b' },
			fonts: { display: 'playfair-display', body: 'lora' },
			ornaments: 'light'
		}
	},
	wording: {
		invocation: { kind: 'custom', text: { en: 'With grateful hearts' } },
		gateLine: { en: 'Our families invite you', hi: 'हमारे परिवार आपको आमंत्रित करते हैं' },
		welcome: { en: 'Come and celebrate with us.' },
		families: { blessings: { en: 'With the blessings of our elders' }, invitedBy: { en: 'With love from both families' } },
		closing: { quote: { en: 'Love is patient' }, message: { en: 'See you there' }, signoff: { en: 'With love' } },
		events: [{ kind: 'mehendi', name: { en: 'Mehendi', hi: 'मेहंदी' } }, { kind: 'reception', name: { en: 'Reception' } }],
		mealOptions: ['Vegetarian', 'Vegan']
	},
	credits: [{ title: 'Garlands', author: 'Asha', license: 'CC0 1.0', source: 'Drawn for DearGather', media: '/seed/gallery-2.jpg' }],
	status: 'draft'
});

const changed = (change: (t: Json) => void): Json => {
	const t = template();
	change(t);
	return t;
};
const check = (t: unknown) => checkTemplate(JSON.stringify(t));
const refusedFields = (t: unknown) => {
	const r = check(t);
	return r.ok ? [] : r.problems.map((p) => p.field);
};

/** Each rule with a template it accepts, one it refuses, and the field the refusal names. */
const RULES: [rule: string, accepted: (t: Json) => void, refused: (t: Json) => void, field: string][] = [
	['id is lowercase letters, digits and hyphens', (t) => (t.id = 'garden-2'), (t) => (t.id = 'Garden 2'), 'id'],
	['version is a whole number from 1', (t) => (t.version = 2), (t) => (t.version = 0), 'version'],
	['name is present', (t) => (t.name = 'Garden'), (t) => delete t.name, 'name'],
	['occasions are ones invitations know', (t) => (t.occasions = ['birthday']), (t) => (t.occasions = ['wake']), 'occasions.0'],
	['tradition is a tag, or left out', (t) => delete t.tradition, (t) => (t.tradition = 'Any Tradition'), 'tradition'],
	['styles are tags', (t) => (t.styles = ['modern']), (t) => (t.styles = [7]), 'styles.0'],
	['languages are ones invitations know', (t) => (t.languages = ['en', 'hi', 'te']), (t) => (t.languages = ['en', 'hi', 'xx']), 'languages.2'],
	['status is draft, ready or retired', (t) => (t.status = 'retired'), (t) => (t.status = 'live'), 'status'],
	['the layout exists', (t) => (t.design = { template: 'minimal' }), (t) => (t.design = { template: 'brutalist' }), 'design.template'],
	['ornaments are full, light or none', (t) => (t.design.theme.ornaments = 'none'), (t) => (t.design.theme.ornaments = 'heavy'), 'design.theme.ornaments'],
	['colours are #rrggbb', (t) => (t.design.theme.colors.accent = '#1f5f5a'), (t) => (t.design.theme.colors.accent = 'teal'), 'design.theme.colors.accent'],
	['text is readable on the background', (t) => (t.design.theme.colors.text = '#000000'), (t) => (t.design.theme.colors.text = '#eeeeee'), 'design.theme.colors.text'],
	[
		"colours suit the layout's own panels",
		(t) => (t.design = { template: 'cinematic', theme: { colors: { background: '#101418', text: '#e9e4da', accent: '#d4a64a' } } }),
		(t) => (t.design = { template: 'cinematic', theme: { colors: { background: '#000000', text: '#777777', accent: '#d4a64a' } } }),
		'design.theme.colors.text'
	],
	['fonts are in THEME_FONTS', (t) => (t.design.theme.fonts.display = 'cinzel'), (t) => (t.design.theme.fonts.display = 'comic-sans'), 'design.theme.fonts.display'],
	['invocation is one invitations know', (t) => (t.wording.invocation = { kind: 'om' }), (t) => (t.wording.invocation = { kind: 'other' }), 'wording.invocation.kind'],
	['suggested event types are ones invitations know', (t) => (t.wording.events[0].kind = 'sangeet'), (t) => (t.wording.events[0].kind = 'rave'), 'wording.events.0.kind'],
	['meal choices are short text', (t) => (t.wording.mealOptions = ['Jain']), (t) => (t.wording.mealOptions = ['x'.repeat(61)]), 'wording.mealOptions.0'],
	['wording is written per language', (t) => (t.wording.welcome = { hi: 'स्वागत है' }), (t) => (t.wording.welcome = 'Welcome'), 'wording.welcome'],
	['wording stays in the languages the template lists', (t) => (t.wording.welcome = { hi: 'स्वागत है' }), (t) => (t.wording.welcome = { te: 'స్వాగతం' }), 'wording.welcome.te'],
	['wording sets no people', (t) => delete t.wording.families, (t) => (t.wording.hosts = { partner1: { name: 'Asha' } }), 'wording.hosts'],
	['wording sets no dates', (t) => (t.wording.events = [{ kind: 'party', name: { en: 'Party' } }]), (t) => (t.wording.events[0].date = '2027-02-13'), 'wording.events.0.date'],
	['wording sets no venues', (t) => (t.wording.events = []), (t) => (t.wording.venues = []), 'wording.venues'],
	['wording sets no contacts', (t) => delete t.wording.closing, (t) => (t.wording.contacts = []), 'wording.contacts'],
	['wording sets no photos', (t) => (t.wording = {}), (t) => (t.wording.cover = { src: '/seed/bride.jpg' }), 'wording.cover'],
	['wording sets no languages for the host', (t) => delete t.wording.welcome, (t) => (t.wording.languages = { default: 'hi', available: ['hi'] }), 'wording.languages'],
	['media is a path under /seed/', (t) => (t.credits[0].media = '/seed/music.mp3'), (t) => (t.credits[0].media = 'https://example.com/a.jpg'), 'credits.0.media'],
	['media is not an uploaded file', (t) => delete t.credits[0].media, (t) => (t.credits[0].media = '/media/abc.jpg'), 'credits.0.media'],
	['media does not climb out of /seed/', (t) => (t.credits[0].media = '/seed/art/a.b.jpg'), (t) => (t.credits[0].media = '/seed/../brand/abc.jpg'), 'credits.0.media'],
	['text names no uploaded file', (t) => (t.credits[0].source = 'Our social media'), (t) => (t.credits[0].source = 'https://deargather.co/media/abc.jpg'), 'credits.0.source'],
	['credits name a licence', (t) => (t.credits = []), (t) => delete t.credits[0].license, 'credits.0.license'],
	['no user account', (t) => (t.credits[0].author = 'DearGather'), (t) => (t.userId = 'user_1'), 'userId'],
	['text has no opening tag', (t) => (t.wording.welcome.en = 'We <3 you, 1 < 2'), (t) => (t.wording.welcome.en = 'Hi <b'), 'wording.welcome.en'],
	['text has no closing tag', (t) => (t.wording.welcome.en = 'and/or <'), (t) => (t.wording.welcome.en = '</p>'), 'wording.welcome.en'],
	['text has no markup declaration', (t) => (t.wording.welcome.en = 'Hello! <'), (t) => (t.wording.welcome.en = '<!-- x'), 'wording.welcome.en'],
	['text has no processing instruction', (t) => (t.wording.welcome.en = 'Coming? <'), (t) => (t.wording.welcome.en = '<?xml'), 'wording.welcome.en'],
	['text has no javascript: address', (t) => (t.name = 'JavaScript party'), (t) => (t.name = 'JavaScript:alert(1)'), 'name'],
	['text has no data: address', (t) => (t.wording.mealOptions = ['No data']), (t) => (t.wording.mealOptions = ['data:text/html,hi']), 'wording.mealOptions.0'],
	['the text rules cover the palette', (t) => (t.design.palette = 'sage'), (t) => (t.design.palette = '<i>'), 'design.palette'],
	['no unknown field', () => {}, (t) => (t.colour = 'red'), 'colour'],
	['no unknown field in the design', (t) => delete t.design.theme, (t) => (t.design.css = 'body{}'), 'design.css'],
	['no unknown field in the theme', (t) => (t.design.theme.corners = 'soft'), (t) => (t.design.theme.css = 'body{}'), 'design.theme.css'],
	['no unknown field in the colours', (t) => (t.design.theme.colors.surface = '#ffffff'), (t) => (t.design.theme.colors.link = '#000000'), 'design.theme.colors.link'],
	['no unknown field in the fonts', (t) => delete t.design.theme.fonts.body, (t) => (t.design.theme.fonts.script = 'lora'), 'design.theme.fonts.script']
];

describe('template check', () => {
	it.each(['temple', 'plain'])('preserves the %s ornament set in template data', (ornamentSet) => {
		const input = changed((t) => (t.design = { template: 'traditional', ornamentSet }));
		expect(check(input)).toEqual({ ok: true, template: { ...input, design: { ...input.design, animations: 'full' } } });
	});

	it('reports an unknown ornament set on its design field', () => {
		expect(refusedFields(changed((t) => (t.design.ornamentSet = 'unknown')))).toEqual(['design.ornamentSet']);
	});

	it('accepts a template that uses every field, and returns it unchanged', () => {
		expect(check(template())).toEqual({ ok: true, template: template() });
	});

	it.each(RULES)('%s', (_rule, accepted, refused, field) => {
		expect(refusedFields(changed(accepted))).toEqual([]);
		expect(refusedFields(changed(refused))).toContain(field);
	});

	it('accepts exactly 64 KB and refuses one byte more', () => {
		const source = JSON.stringify(template());
		const bytes = new TextEncoder().encode(source).length;
		expect(MAX_TEMPLATE_BYTES).toBe(64 * 1024);
		expect(checkTemplate(source + ' '.repeat(MAX_TEMPLATE_BYTES - bytes)).ok).toBe(true);
		expect(checkTemplate(source + ' '.repeat(MAX_TEMPLATE_BYTES - bytes + 1))).toMatchObject({ ok: false, problems: [{ field: 'template' }] });
	});

	it.each<[string, string]>([
		['tag openers', '<'.repeat(60_000)],
		['media path', '/media'.repeat(10_000)],
		['seed path', '/seed' + '/a.'.repeat(20_000) + '!'],
		['words', 'data '.repeat(12_000)]
	])('checks a full-size file of %s quickly', (_name, filler) => {
		const files = [
			changed((t) => (t.name = filler)),
			changed((t) => (t.wording.welcome.en = filler)),
			changed((t) => (t.credits[0].media = filler)),
			changed((t) => (t.design.palette = filler))
		];
		const start = performance.now();
		for (const t of files) expect(check(t).ok).toBe(false);
		expect(performance.now() - start).toBeLessThan(1000);
	});

	it('checks a full-size file of many or deeply nested values quickly', () => {
		const start = performance.now();
		expect(check(changed((t) => (t.styles = Array(30_000).fill(1)))).ok).toBe(false);
		expect(check(changed((t) => Object.assign(t.wording, Object.fromEntries(Array.from({ length: 6000 }, (_, i) => [`k${i}`, 1])))))).toMatchObject({ ok: false });
		expect(checkTemplate(`{"id":${'['.repeat(30_000)}${']'.repeat(30_000)}}`).ok).toBe(false);
		expect(performance.now() - start).toBeLessThan(1000);
	});

	it('refuses a field named __proto__', () => {
		const source = JSON.stringify(template()).replace('{', '{"__proto__":{"userId":"user_1"},');
		expect(checkTemplate(source)).toMatchObject({ ok: false, problems: [{ field: '__proto__' }] });
	});

	it('refuses text that is not JSON', () => {
		expect(checkTemplate('{')).toMatchObject({ ok: false, problems: [{ field: 'template' }] });
	});
});

describe('template loader', () => {
	const file = (change: (t: Json) => void = () => {}) => JSON.stringify(changed(change));

	it('checks every data file in the folder', () => {
		const files = readdirSync(import.meta.dirname, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.json'));
		expect(loadTemplates()).toHaveLength(files.length);
	});

	it('names the file and the field of an invalid template', () => {
		const load = (source: string) => () => loadTemplates({ './garden-evening.json': source }, ['garden-evening']);
		expect(load(file())()).toEqual([template()]);
		expect(load(file((t) => (t.status = 'live')))).toThrow(/garden-evening\.json.*status/);
	});

	it('keeps ids: a template cannot be removed, renamed, unlisted or doubled', () => {
		const known = ['garden-evening'];
		expect(loadTemplates({ './hindu/garden-evening.json': file() }, known)).toHaveLength(1);
		expect(() => loadTemplates({}, known)).toThrow(/garden-evening/);
		expect(() => loadTemplates({ './garden-evening.json': file((t) => (t.id = 'garden')) }, known)).toThrow(/id/);
		expect(() => loadTemplates({ './garden-evening.json': file() }, [])).toThrow(/ids\.ts/);
		expect(() => loadTemplates({ './garden-evening.json': file(), './a/garden-evening.json': file() }, known)).toThrow(/twice/);
	});

	it('offers hosts only ready templates, and drafts on a local preview', () => {
		const all = ['draft', 'ready', 'retired'].map((status) => {
			const r = check(changed((t) => Object.assign(t, { id: status, status })));
			if (!r.ok) throw new Error('fixture');
			return r.template;
		});
		expect(offeredTemplates(all).map((t) => t.id)).toEqual(['ready']);
		expect(offeredTemplates(all, { drafts: true }).map((t) => t.id)).toEqual(['draft', 'ready']);
	});
});

describe('invitations stored before templates were data', () => {
	const stored = (kind: string, mealOptions: string[]) => ({
		version: 1,
		region: 'IN',
		occasion: 'wedding',
		languages: { default: 'en', available: ['en', 'te'] },
		timezone: 'Asia/Kolkata',
		hosts: { partner1: { name: { en: 'Zoya' }, photo: { src: '/media/abc.jpg' } }, partner2: { name: 'Daniel' } },
		invocation: { kind, text: 'A <b>line</b>' },
		welcome: 'Welcome',
		cover: { src: 'https://example.com/a.jpg' },
		story: [],
		events: EVENT_KINDS.map((k) => ({ id: k, kind: k, name: { en: k }, date: '2027-01-10', start: '18:00' })),
		venues: [],
		gallery: [],
		rsvp: { enabled: true, allowPlusOnes: true, maxPlusOnes: 4, mealOptions },
		contacts: [{ name: 'Asha', phone: '+91 98765 43210' }]
	});

	it.each(INVOCATIONS)('content with every event kind and the %s invocation stays as it is', (kind) => {
		for (const meals of [['Vegetarian', 'Non-vegetarian', 'Jain'], ['Chicken', 'Fish', 'Vegetarian']]) {
			expect(invitationContentSchema.parse(stored(kind, meals))).toEqual(stored(kind, meals));
		}
	});

	it.each(INVOCATIONS)('keeps the current starter meals with the %s invocation', (kind) => {
		const row = stored(kind, ['Vegetarian', 'Non-vegetarian', 'Vegan']);
		expect(invitationContentSchema.parse(row)).toEqual(row);
	});

	it('knows the same template ids, event kinds and invocations', () => {
		expect(TEMPLATE_IDS).toEqual(['cinematic', 'floral', 'traditional', 'minimal']);
		expect(EVENT_KINDS).toEqual([
			'engagement', 'haldi', 'mehendi', 'sangeet', 'wedding', 'reception', 'rehearsal-dinner', 'ceremony',
			'cocktail-hour', 'brunch', 'shower', 'birthday', 'graduation', 'party', 'other'
		]);
		expect(INVOCATIONS).toEqual(['none', 'ganesha', 'om', 'bismillah', 'ik-onkar', 'cross', 'custom']);
	});

	it.each(TEMPLATE_IDS)('%s designs stay as they are', (id) => {
		const theme = { colors: TEMPLATES[id].starter, fonts: { display: 'cinzel', body: 'lora' }, corners: 'soft', ornaments: 'none', opening: 'none' };
		for (const palette of TEMPLATES[id].palettes.map((p) => p.id)) {
			const design = { template: id, palette, animations: 'full', theme };
			expect(designSchema.parse(design)).toEqual(design);
		}
		// Fields the design does not know are still dropped, not refused.
		expect(designSchema.parse({ template: id, animations: 'none', old: 1 })).toEqual({ template: id, animations: 'none' });
	});
});
