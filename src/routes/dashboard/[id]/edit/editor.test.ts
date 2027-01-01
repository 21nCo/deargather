import { render } from 'svelte/server';
import { expect, it, vi } from 'vitest';
import { designSchema, EVENT_KINDS, invitationContentSchema, isCoupleOccasion, OCCASIONS, type InvitationContent, type Occasion } from '#lib/invitation/schema.ts';
import { timeZoneKey } from '#lib/editor/time-zone-links.ts';
import { starterContent } from '#lib/server/invitations.ts';
import Editor, { openEditorField } from './+page.svelte';
import source from './+page.svelte?raw';

function renderEditor(content: InvitationContent): string {
	const id = 'test-invitation';
	const { body } = render(Editor, {
		props: {
			params: { id },
			form: null,
			data: {
				id,
				slug: id,
				title: 'Test invitation',
				email: 'host@example.test',
				content,
				design: designSchema.parse({ template: 'minimal' }),
				updatedAt: '2026-12-01T00:00:00.000Z'
			}
		}
	});
	return body;
}

it.each([
	['Asia/Calcutta', 'India - Kolkata', 'Asia/Kolkata'],
	['Europe/Kiev', 'Europe/Kiev', 'Europe/Kyiv'],
	['America/Coral_Harbour', 'America/Coral_Harbour', 'America/Atikokan']
])('keeps the stored zone %s and displays it once', (timezone, zoneLabel, primaryZone) => {
	const content = invitationContentSchema.parse({
		occasion: 'engagement',
		region: 'US',
		timezone,
		hosts: { partner1: { name: 'Leila' } },
		events: [{ id: 'engagement', kind: 'engagement', name: 'Engagement', date: '2027-03-26', start: '10:00' }]
	});
	const body = renderEditor(content);
	expect(body).toContain('<label for="ed-occasion" class="ed-label">Occasion</label>');
	expect(body).toContain('<option value="wedding">Wedding</option>');
	expect(body).toContain('<option value="engagement" selected="">Engagement</option>');
	expect(body).toContain('<option value="celebration">Other celebration</option>');
	expect(body).toContain('<span class="ed-label">Region</span>');
	expect(body).toContain('<option value="IN">India</option>');
	expect(body).toContain('<option value="US" selected="">United States</option>');
	expect(body).toContain(`<option value="${timezone}" selected="">${zoneLabel}</option>`);
	expect(body).not.toContain(`<option value="${primaryZone}">`);
	expect(timeZoneKey(timezone)).toBe(timeZoneKey(primaryZone));
});

it('uses celebration and event wording in the birthday editor', () => {
	const content = invitationContentSchema.parse({
		occasion: 'birthday',
		region: 'US',
		timezone: 'America/Chicago',
		hosts: { partner1: { name: 'Avery' } },
		events: [{ id: 'birthday', kind: 'birthday', name: 'Birthday', date: '2027-03-26', start: '17:00' }]
	});
	const body = renderEditor(content);
	expect(body).toContain("Who we're celebrating");
	expect(body).toContain('Events');
	expect(body).toContain('Event 1');
	expect(body).toContain('A tall photo works best.');
	expect(body).toContain('<option value="birthday" selected="">Birthday</option>');
});

it.each([
	['America/Coral_Harbour', 'America/Atikokan', 'America/Panama'],
	['Atlantic/Jan_Mayen', 'Arctic/Longyearbyen', 'Europe/Berlin'],
	['Africa/Timbuktu', 'Africa/Bamako', 'Africa/Abidjan'],
	['Antarctica/South_Pole', 'Antarctica/McMurdo', 'Pacific/Auckland'],
	['Pacific/Yap', 'Pacific/Chuuk', 'Pacific/Port_Moresby']
])('keeps %s with its geographic identifier in the picker', (alias, geographicZone, mergedZone) => {
	expect(timeZoneKey(alias)).toBe(timeZoneKey(geographicZone));
	expect(timeZoneKey(alias)).not.toBe(timeZoneKey(mergedZone));
});

/** An invitation with every list and optional part open, so each field and its example is on the page. */
const fullContent = (occasion: Occasion, region: 'IN' | 'US', partner2 = true) =>
	invitationContentSchema.parse({
		occasion,
		region,
		hosts: { partner1: { name: 'Leila' }, partner2: partner2 ? { name: 'Noor' } : undefined },
		families: { blessings: 'Asha and Ravi' },
		story: [{ title: 'One' }],
		events: [{ id: 'one', kind: 'other', name: 'One', date: '2027-03-26', start: '10:00' }],
		venues: [{ id: 'one', name: 'One', address: 'One' }],
		gallery: [{ src: '/media/one.jpg' }],
		closing: {},
		contacts: [{ name: 'Noor', phone: '1' }]
	});

const decode = (s: string) => s.replaceAll('&quot;', '"').replaceAll('&#39;', "'").replaceAll('&amp;', '&');
const placeholders = (html: string) => [...html.matchAll(/\splaceholder="([^"]*)"/g)].map((m) => decode(m[1])).filter(Boolean);

// Every example shown while the invocation is None. Add a new one only when it fits any couple,
// celebration, tradition and place.
const NEUTRAL_EXAMPLES = [
	'Alex', 'Sam', 'As it should appear on the invitation', 'Names of the parents', 'A & S', 'Description', 'Names of grandparents or elders',
	'Our families request the pleasure of your company', 'With love from our families', 'Welcome dinner', 'The Garden Hall',
	'123 Main St, Austin, TX 78701', '12 Garden Road, Riverside', 'Austin', 'Riverside', 'https://maps.app.goo.gl/…',
	'Parking at the venue', 'Summer 2021', 'Alex & Sam', 'Name', "Alex's parent", '+1 …', '+91 …'
];

it('shows only neutral examples while the invocation is None', () => {
	const shown = new Set(OCCASIONS.flatMap((o) => (['IN', 'US'] as const).flatMap((r) => placeholders(renderEditor(fullContent(o, r))))));
	expect([...shown].sort()).toEqual([...NEUTRAL_EXAMPLES].sort());
	// Examples written in the page but missing above would go unchecked. Only the invocation line may be missing.
	const written = [...source.matchAll(/\splaceholder=(?:"([^"]*)"|\{((?:[^{}]|\{[^}]*\})*)\})/g)];
	expect(written.filter(([, text]) => text !== undefined && !shown.has(text)).map((m) => m[1])).toEqual([]);
	const dynamic = written.flatMap(([, , code]) => (code === undefined ? [] : [code]));
	expect(dynamic.filter((code) => !code.startsWith("content.region === 'US' ?"))).toEqual(['invocationPlaceholder[content.invocation.kind]']);
});

it.each(OCCASIONS)('names the two people to fit a %s', (occasion) => {
	const couple = ['Partner 1', 'Partner 2', 'Portrait of partner 1', 'Portrait of partner 2', 'Remove partner 2'];
	const others = ['First person', 'Second person', 'Portrait of the first person', 'Portrait of the second person', 'Remove second person'];
	const [present, absent] = isCoupleOccasion(occasion) ? [couple, others] : [others, couple];
	const body = renderEditor(fullContent(occasion, 'IN'));
	for (const label of present) expect(body).toContain(label);
	for (const label of absent) expect(body).not.toContain(label);
	expect(renderEditor(fullContent(occasion, 'IN', false))).toContain(isCoupleOccasion(occasion) ? 'Add partner 2' : 'Add second person');
});

it('offers every event type once, general ones first and the tradition-specific ones in a labelled group', () => {
	const body = renderEditor(fullContent('wedding', 'IN'));
	const select = body.match(/>Type<\/span>[\s\S]*?<select[^>]*>([\s\S]*?)<\/select>/)![1];
	const [general, grouped] = select.split('<optgroup label="South Asian wedding events">');
	const values = (html: string) => [...html.matchAll(/<option value="([^"]+)"/g)].map((m) => m[1]);
	expect(values(grouped)).toEqual(['haldi', 'mehendi', 'sangeet']);
	expect([...values(general), ...values(grouped)].sort()).toEqual([...EVENT_KINDS].sort());
});

it('keeps a blessings line the host already wrote', () => {
	const content = fullContent('wedding', 'IN');
	content.families = { blessings: 'Asha and Ravi' };
	const body = renderEditor(content);
	expect(body).toContain('With the blessings of');
	expect(body).toContain('Asha and Ravi');
	expect(renderEditor({ ...content, families: undefined })).toContain('Add a line about your families');
});

it.each([
	['ed-blessings', 'textarea', 'Names of grandparents or elders'],
	['ed-partner2-name', 'input', 'Sam']
])('focuses %s after opening it and renders its example', async (id, tag, placeholder) => {
	const body = renderEditor(fullContent('wedding', 'IN'));
	expect(body).toMatch(new RegExp(`<${tag}\\b(?=[^>]*id="${id}")(?=[^>]*placeholder="${placeholder}")`));

	const open = vi.fn();
	const focus = vi.fn();
	const getElementById = vi.fn().mockReturnValue({ focus });
	vi.stubGlobal('document', { getElementById });
	try {
		const opened = openEditorField(open, id);
		expect(open).toHaveBeenCalledTimes(1);
		expect(getElementById).not.toHaveBeenCalled();
		await opened;
		expect(getElementById).toHaveBeenCalledExactlyOnceWith(id);
		expect(focus).toHaveBeenCalledTimes(1);
	} finally {
		vi.unstubAllGlobals();
	}
});

it('starts a new wedding without a blessings field and offers one', () => {
	const body = renderEditor(starterContent({ partner1: 'Leila', partner2: 'Noor', date: '2027-03-26' }));
	expect(body).toContain('Invited by');
	expect(body).toContain('Add a blessings line');
	expect(body).not.toContain('With the blessings of');
});

it.each(['en', 'hi'] as const)('shows the field for stored blessings written in %s', (lang) => {
	const content = fullContent('wedding', 'IN');
	content.languages = { default: 'en', available: ['en', 'hi'] };
	content.families = { blessings: { [lang]: 'Asha and Ravi' } };
	const body = renderEditor(content);
	expect(body).toContain('With the blessings of');
	expect(body).toContain('Invited by');
	expect(body).not.toContain('Add a blessings line');
});

it('offers only the families line while an invitation has no families', () => {
	const body = renderEditor({ ...fullContent('wedding', 'IN'), families: undefined });
	expect(body).toContain('Add a line about your families');
	for (const label of ['Add a blessings line', 'With the blessings of', 'Invited by']) expect(body).not.toContain(label);
});
