import { render } from 'svelte/server';
import { expect, it } from 'vitest';
import { designSchema, invitationContentSchema, type InvitationContent } from '#lib/invitation/schema.ts';
import { timeZoneKey } from '#lib/editor/time-zone-links.ts';
import Editor from './+page.svelte';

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
		hosts: { partner1: { name: 'Test Host' } },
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
		hosts: { partner1: { name: 'Avery Example' } },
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
