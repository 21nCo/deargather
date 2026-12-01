import { describe, expect, it } from 'vitest';
import { getDb } from './db/client.ts';
import { migratedD1 } from './test-d1.ts';
import { changeSlug, createInvitation, freeSlug } from './invitations.ts';
import { RESERVED_SLUGS } from './slugs.ts';

describe('changing an invitation link', () => {
	it('checks ownership, format, reserved words and links already in use', async () => {
		const d1 = await migratedD1();
		const db = getDb(d1);
		await d1.prepare("INSERT INTO authfn_users (id, primary_email, created_at, updated_at) VALUES ('u1', 'a@example.com', 0, 0), ('u2', 'b@example.com', 0, 0)").bind().run();
		const a = await createInvitation(db, 'u1', { partner1: 'Meera', partner2: 'Karthik', date: '2027-02-13' });
		const b = await createInvitation(db, 'u2', { partner1: 'Simran', partner2: 'Tenzin', date: '2027-03-01' });

		expect(await changeSlug(db, a.id, 'u1', 'meera-and-karthik')).toBe('ok');
		expect(await changeSlug(db, a.id, 'u1', 'meera-and-karthik')).toBe('unchanged');
		expect(await changeSlug(db, a.id, 'u2', 'stolen-link')).toBe('not_found');
		expect(await changeSlug(db, b.id, 'u2', 'meera-and-karthik')).toBe('taken');
		expect(await changeSlug(db, b.id, 'u2', 'sample-meera-weds-karthik')).toBe('taken'); // a sample invitation
		expect(await changeSlug(db, b.id, 'u2', 'sample-avery-and-jordan')).toBe('taken');
		expect(await freeSlug(db, 'sample-avery-and-jordan')).toBe('sample-avery-and-jordan-2');
		expect(await changeSlug(db, b.id, 'u2', 'karthik-weds-meera')).toBe('taken'); // an earlier sample slug
		for (const bad of ['dashboard', 'ab', 'Has-Caps', 'two--hyphens', '-edge', 'a'.repeat(65)]) {
			expect(await changeSlug(db, b.id, 'u2', bad)).toBe('invalid');
		}
		// The old link is free again.
		expect(await changeSlug(db, b.id, 'u2', a.slug)).toBe('ok');
	});
});

describe('reserved links', () => {
	it('reserves every top-level route, so no invitation can shadow one', async () => {
		const fsModule: string = 'node:fs';
		const { readdirSync } = (await import(/* @vite-ignore */ fsModule)) as {
			readdirSync(path: string, o: { withFileTypes: true }): { name: string; isDirectory(): boolean }[];
		};
		const routes = readdirSync('src/routes', { withFileTypes: true })
			// `.well-known` can't collide: slugs only use a-z, 0-9 and hyphens (SLUG_PATTERN).
			.filter((d) => d.isDirectory() && !d.name.startsWith('[') && !d.name.startsWith('(') && !d.name.startsWith('.'))
			.map((d) => d.name);
		expect(routes.length).toBeGreaterThan(0);
		expect(routes.filter((r) => !RESERVED_SLUGS.has(r))).toEqual([]);
	});
});
