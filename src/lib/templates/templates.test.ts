import { describe, expect, it } from 'vitest';
import { render } from 'svelte/server';
import { TEMPLATES, paletteOf, templateComponent } from './registry.ts';
import { findSeedInvitation, SEED_INVITATIONS } from '#lib/server/seed.ts';
import { designSchema, TEMPLATE_IDS, type Design } from '#lib/invitation/schema.ts';
import { THEME_ORNAMENTS } from '#lib/invitation/theme.ts';
import { tx } from '#lib/invitation/i18n.ts';

const escape = (s: string) => s.replaceAll('&', '&amp;');

const sample = SEED_INVITATIONS[0];

it.each([
	['IN', '13 · 02 · 2027'],
	['US', '02 · 13 · 2027']
] as const)('uses the %s date order for the Cinematic stamp', (region, stamp) => {
	const { body } = render(templateComponent('cinematic'), {
		props: {
			content: { ...sample.content, region },
			design: { template: 'cinematic', animations: 'none' },
			lang: 'en',
			slug: sample.slug,
			hideLanguageSwitch: true
		}
	});
	expect(body.match(/<p class="stamp seq-6[^"]*">([^<]*)/)?.[1]).toBe(stamp);
});

it('keeps the wedding seed guest headings', () => {
	const { body } = render(templateComponent('cinematic'), {
		props: {
			content: sample.content, design: sample.design, lang: 'en', slug: sample.slug,
			skipGate: true, hideLanguageSwitch: true
		}
	});
	expect(body.match(/You are invited to the wedding of|The Couple|The Celebrations/g)).toMatchInlineSnapshot(`
		[
		  "You are invited to the wedding of",
		  "The Couple",
		  "The Celebrations",
		]
	`);
});

it.each(TEMPLATE_IDS)('%s has a readable heading when names are missing', (template) => {
	const props = {
		content: { ...sample.content, occasion: 'baby-shower' as const, hosts: { partner1: { name: {} } } },
		design: { template, animations: 'none' as const },
		lang: 'en' as const, slug: sample.slug, skipGate: true, hideLanguageSwitch: true
	};
	const { body } = render(templateComponent(template), { props });
	expect(body.match(/<h1[^>]*>[^<]*<\/h1>/)?.[0])
		.toMatch(/tabindex="-1">Please join us for a baby shower<\/h1>/);

	const onlySecond = render(templateComponent(template), {
		props: {
			...props,
			content: { ...props.content, hosts: { ...props.content.hosts, partner2: { name: 'Jordan' } } }
		}
	});
	const hero = onlySecond.body.match(/<h1[^>]*>[\s\S]*?<\/h1>/)?.[0];
	expect(hero).toContain('Jordan');
	expect(hero).not.toContain('aria-label="and"');
});

it.each([
	['wedding', 'en', 'You are invited to celebrate'],
	['engagement', 'en', 'You are invited to celebrate'],
	['celebration', 'es', 'Te invitamos a celebrar']
] as const)('uses a standalone %s heading in %s without names', (occasion, lang, heading) => {
	const { body } = render(templateComponent('minimal'), {
		props: {
			content: { ...sample.content, occasion, hosts: { partner1: { name: {} } } },
			design: { template: 'minimal', animations: 'none' },
			lang, slug: sample.slug, skipGate: true, hideLanguageSwitch: true
		}
	});
	expect(body).toMatch(new RegExp(`<h1[^>]*>${heading}</h1>`));
});

it.each([
	['es', 'A quién celebramos'],
	['hi', 'जिनके लिए यह जश्न है'],
	['te', 'ఈ వేడుక ఎవరి కోసం']
] as const)('localizes the celebration people heading in %s', (lang, heading) => {
	const { body } = render(templateComponent('minimal'), {
		props: {
			content: { ...sample.content, occasion: 'celebration' },
			design: { template: 'minimal', animations: 'none' },
			lang, slug: sample.slug, skipGate: true, hideLanguageSwitch: true
		}
	});
	expect(body.match(/<h2 id="mn-couple"[^>]*>([^<]*)<\/h2>/)?.[1]).toBe(heading);
	if (lang === 'es') expect(body).toContain('Te invitamos a celebrar con');
});

it('renders the US wedding sample in Minimal', () => {
	const wedding = findSeedInvitation('sample-avery-and-jordan')!;
	expect(wedding).toMatchObject({
		title: 'Avery & Jordan',
		design: { template: 'minimal' },
		content: {
			region: 'US',
			timezone: 'America/Chicago',
			languages: { default: 'en', available: ['en'] },
			invocation: { kind: 'none' },
			rsvp: { mealOptions: ['Chicken', 'Fish', 'Vegetarian'] }
		}
	});
	expect(wedding.content.events.map(({ kind, date }) => [kind, date])).toEqual([
		['rehearsal-dinner', '2027-06-11'],
		['ceremony', '2027-06-12'],
		['cocktail-hour', '2027-06-12'],
		['reception', '2027-06-12']
	]);
	expect(wedding.content.venues.map(({ city }) => city)).toEqual(['Chicago', 'Chicago']);

	const { body } = render(templateComponent('minimal'), {
		props: {
			content: wedding.content, design: wedding.design, lang: 'en', slug: wedding.slug,
			skipGate: true, hideLanguageSwitch: true
		}
	});
	for (const text of ['Avery', 'Jordan', 'Rehearsal dinner', 'Ceremony', 'Cocktail hour', 'Reception',
		'Friday, June 11, 2027', 'Saturday, June 12, 2027', '6:00 PM', 'Chicago', '+1 (312) 555-0112']) {
		expect(body).toContain(text);
	}
	expect(body).toContain('src="/seed/us-wedding-reception.jpg"');
});

it.each(TEMPLATE_IDS)('%s shows the Spanish invitation copy and host content', (template) => {
	const { body } = render(templateComponent(template), {
		props: {
			content: {
				...sample.content,
				region: 'US',
				languages: { default: 'en', available: ['en', 'es'] },
				hosts: { partner1: { name: { en: 'Paul', es: 'Pablo' } }, partner2: { name: 'Lucía' } }
			},
			design: { template, animations: 'none' },
			lang: 'es',
			slug: sample.slug,
			skipGate: true,
			hideLanguageSwitch: true
		}
	});
	expect(body).toContain('lang="es"');
	expect(body).toContain('Te invitamos a la boda de');
	expect(body).toContain('Pablo');
	expect(body).toContain('Enviar respuesta');
	expect(body).toContain('Creado con DearGather');
});

describe('every template renders the sample invitation', () => {
	for (const id of TEMPLATE_IDS) {
		const info = TEMPLATES[id];
		const palettes = info.palettes.length ? info.palettes.map((p) => p.id) : [undefined];
		for (const palette of palettes) {
			it(`${id} (${palette ?? 'default'})`, () => {
				const { body } = render(templateComponent(id), {
					props: {
						content: sample.content,
						design: { template: id, palette, animations: 'full' },
						lang: 'en',
						slug: sample.slug,
						// The language switch reads SvelteKit's page state, which only exists inside a request.
						hideLanguageSwitch: true
					}
				});
				expect(body).toContain('Karthik');
				expect(body).toContain('Meera');
				// Every function is on the page.
				for (const e of sample.content.events) expect(body).toContain(escape(tx(e.name, 'en')));
				if (palette) expect(body).toContain(`data-palette="${palette}"`);
			});
		}

		it(`${id} renders in the invitation's other language`, () => {
			const { body } = render(templateComponent(id), {
				props: { content: sample.content, design: { template: id, animations: 'none' }, lang: 'te', slug: sample.slug, skipGate: true, hideLanguageSwitch: true }
			});
			expect(body).toContain('lang="te"');
			expect(body).toContain('కార్తీక్');
		});

		it.each([
			['wedding', 'You are invited to the wedding of'],
			['engagement', 'You are invited to the engagement of'],
			['celebration', 'You are invited to celebrate'],
			['birthday', "You're invited to celebrate"],
			['baby-shower', 'Please join us for a baby shower honoring'],
			['bridal-shower', 'Please join us for a bridal shower honoring'],
			['graduation', 'Join us to celebrate the graduation of']
		] as const)(`${id} uses %s wording`, (occasion, heading) => {
			const peopleHeading = ['wedding', 'engagement'].includes(occasion) ? 'The Couple' : "Who we're celebrating";
			const { body } = render(templateComponent(id), {
				props: {
					content: { ...sample.content, occasion },
					design: { template: id, animations: 'none' },
					lang: 'en',
					slug: sample.slug,
					skipGate: true,
					hideLanguageSwitch: true
				}
			});
			expect(body).toContain(heading);
			expect(body).toContain(peopleHeading);
		});
	}

	it('each template is built and has palettes to choose from', () => {
		for (const id of TEMPLATE_IDS) {
			expect(TEMPLATES[id].component).not.toBeNull();
			expect(TEMPLATES[id].palettes.length).toBeGreaterThan(0);
		}
	});

	it('each template has a sample invitation', () => {
		const used = new Set(SEED_INVITATIONS.map((s) => s.design.template));
		for (const id of TEMPLATE_IDS) expect(used.has(id)).toBe(true);
	});

	it("a palette saved for another template falls back to the template's first palette", () => {
		expect(paletteOf({ template: 'floral', palette: 'maroon' })).toBe('blush');
		expect(paletteOf({ template: 'floral' })).toBe('blush');
		expect(paletteOf({ template: 'floral', palette: 'jasmine' })).toBe('jasmine');
		expect(paletteOf({ template: 'cinematic', palette: 'maroon' })).toBe('maroon');
	});
});

describe('Traditional ornament sets', () => {
	const curtainMotifs = ['toran', 'gate-lamp'];
	const pageMotifs = ['hero-toran', 'hero-kolam', 'welcome-lamp', 'band-kolam top', 'band-kolam bottom', 'closing-toran'];
	const motifs = (body: string) => Array.from(body.matchAll(/<svg class="([^"]+)"/g), ([, cls]) =>
		cls.split(/\s+/).filter((name) => name !== 'lamp' && !name.startsWith('svelte-')).join(' '))
		.filter((cls) => [...curtainMotifs, ...pageMotifs].includes(cls));

	function renderTraditional(design: Design) {
		return render(templateComponent('traditional'), {
			props: { content: sample.content, design, lang: 'en', slug: sample.slug, hideLanguageSwitch: true }
		}).body;
	}

	for (const { id: palette } of TEMPLATES.traditional.palettes) {
		it.each(THEME_ORNAMENTS)(`keeps ${palette} with %s legacy decorations and lets a set replace them`, (ornaments) => {
			const legacy = designSchema.parse({ template: 'traditional', palette, animations: 'full', theme: { ornaments } });
			expect(legacy).not.toHaveProperty('ornamentSet');
			const legacyBody = renderTraditional(legacy);
			expect(legacyBody).toContain(`data-ornaments="${ornaments}"`);
			expect(motifs(legacyBody)).toEqual([...curtainMotifs, ...pageMotifs]);

			const temple = designSchema.parse({ ...legacy, ornamentSet: 'temple' });
			const templeBody = renderTraditional(temple);
			expect(templeBody).toContain(`data-ornaments="${ornaments}"`);
			expect(motifs(templeBody)).toEqual(ornaments === 'none' ? pageMotifs : [...curtainMotifs, ...pageMotifs]);

			const plain = designSchema.parse({ ...legacy, ornamentSet: 'plain' });
			const plainBody = renderTraditional(plain);
			expect(plainBody).toContain('role="dialog"');
			expect(plainBody).toContain('Karthik');
			expect(motifs(plainBody)).toEqual([]);
		});
	}
});
