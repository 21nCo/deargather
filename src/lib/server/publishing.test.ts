import { describe, expect, it } from 'vitest';
import { qrPath, qrSvg } from '../qr.ts';
import { occasionHeading } from '../invitation/i18n.ts';
import { shareMessage, whatsappHref } from '../invitation/share.ts';
import { namesSize, ogCard, ogText, ogVersion } from './og.ts';
import { starterContent } from './invitations.ts';
import { invitationContentSchema, designSchema } from '../invitation/schema.ts';

const content = () => starterContent({ partner1: 'Meera', partner2: 'Karthik', date: '2027-02-13' });
const design = designSchema.parse({ template: 'floral', palette: 'marigold' });

describe('QR codes', () => {
	it('draws a square code with a quiet zone', () => {
		const qr = qrPath('https://deargather.co/meera-weds-karthik');
		expect(qr.size).toBeGreaterThanOrEqual(21 + 8);
		expect(qr.d).toMatch(/^M\d+ \d+h\d+v1h-\d+z/);
		// The quiet zone (first 4 rows) stays empty.
		expect(qr.d).not.toMatch(/M\d+ [0-3]h/);
		expect(qrPath('https://deargather.co/meera-weds-karthik')).toEqual(qr);
	});

	it('makes a standalone SVG file', () => {
		const svg = qrSvg(qrPath('https://deargather.co/x-y'));
		expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true);
		expect(svg).toContain('fill="#000"');
	});
});

describe('share message', () => {
	it('names the couple, date and link', () => {
		const msg = shareMessage(content(), 'https://deargather.co/meera-weds-karthik');
		expect(msg).toContain("You're invited to the wedding of Meera & Karthik on Saturday, 13 February 2027.");
		expect(msg.endsWith('Open the invitation: https://deargather.co/meera-weds-karthik')).toBe(true);
	});

	it('names the engagement in the message', () => {
		const c = content();
		c.occasion = 'engagement';
		expect(shareMessage(c, 'https://example.com/test-engagement')).toContain(
			"You're invited to the engagement of Meera & Karthik"
		);
	});

	it('adds the city of the main venue', () => {
		const c = invitationContentSchema.parse({
			...content(),
			venues: [{ id: 'v1', name: 'Hall', address: 'Road 1, Jubilee Hills, Hyderabad' }],
			events: [{ ...content().events[0], venueId: 'v1' }]
		});
		expect(shareMessage(c, 'https://x.example/a-b')).toContain('in Hyderabad.');
	});

	it('encodes the whole message for WhatsApp', () => {
		expect(whatsappHref('A & B\nhttps://x.example/a?b=1')).toBe(
			'https://wa.me/?text=A%20%26%20B%0Ahttps%3A%2F%2Fx.example%2Fa%3Fb%3D1'
		);
	});
});

it.each([
	['IN', 'Saturday, 13 February 2027'],
	['US', 'Saturday, February 13, 2027']
] as const)('uses the %s date on the link card and share message', (region, date) => {
	const c = { ...content(), region };
	expect(ogText(c).date).toBe(date);
	expect(shareMessage(c, 'https://example.test/invitation')).toContain(`on ${date}.`);
});

it.each([
	['birthday', "You're invited to celebrate", 'Birthday invitation', "You're invited to a birthday celebration"],
	['baby-shower', 'Please join us for a baby shower honoring', 'Baby shower invitation', 'Please join us for a baby shower'],
	['bridal-shower', 'Please join us for a bridal shower honoring', 'Bridal shower invitation', 'Please join us for a bridal shower'],
	['graduation', 'Join us to celebrate the graduation of', 'Graduation invitation', 'Join us for a graduation celebration']
] as const)('uses the %s occasion across guest and sharing copy', (occasion, heading, noNameLabel, noNameMessage) => {
	const c = starterContent({ partner1: 'Avery Example', partner2: '', occasion, date: '2027-02-13', region: 'US' });
	for (const lang of ['en', 'hi', 'te'] as const) expect(occasionHeading(occasion, lang)).toBe(heading);
	expect(ogText(c).label).toBe(heading);
	expect(shareMessage(c, 'https://example.test/invitation')).toBe(
		`${heading} Avery Example on Saturday, February 13, 2027.\n\nOpen the invitation: https://example.test/invitation`
	);

	c.hosts.partner1.name = { te: 'ఆవెరీ' };
	expect(ogText(c)).toMatchObject({ label: noNameLabel, names: "You're invited" });
	c.hosts.partner1.name = {};
	expect(shareMessage(c, 'https://example.test/invitation')).toBe(
		`${noNameMessage} on Saturday, February 13, 2027.\n\nOpen the invitation: https://example.test/invitation`
	);
});

describe('link preview card', () => {
	it.each([
		[undefined, 'Larkswell'],
		[{ en: 'Fernwick', te: 'ఫెర్న్‌విక్' }, 'Fernwick']
	])('uses the same venue city in the link card and share message', (city, expected) => {
		const base = content();
		const c = invitationContentSchema.parse({
			...base,
			region: 'US',
			venues: [{ id: 'sparrow-hall', name: 'Sparrow Hall', address: '123 Sparrow Ln, Larkswell, TX 78701', city }],
			events: [{ ...base.events[0], venueId: 'sparrow-hall' }]
		});
		expect(ogText(c).place).toBe(expected);
		expect(shareMessage(c, 'https://example.com/test-invitation')).toContain(`in ${expected}.`);
	});

	it('uses the drawable address city when the explicit city cannot be drawn on the card', () => {
		const base = content();
		const c = invitationContentSchema.parse({
			...base,
			venues: [{ id: 'sparrow-hall', name: 'Sparrow Hall', address: '123 Sparrow Ln, Larkswell, TX 78701', city: { te: 'లార్క్స్‌వెల్' } }],
			events: [{ ...base.events[0], venueId: 'sparrow-hall' }]
		});
		expect(ogText(c).place).toBe('Larkswell');
	});

	it('names the engagement on the card', () => {
		const c = content();
		c.occasion = 'engagement';
		expect(ogText(c).label).toBe('You are invited to the engagement of');
	});

	it('uses a standalone engagement label when the names cannot be rendered', () => {
		const c = content();
		c.occasion = 'engagement';
		c.hosts.partner1.name = { te: 'మీరా' };
		c.hosts.partner2 = { name: { te: 'కార్తీక్' } };
		expect(ogText(c)).toMatchObject({ label: 'Engagement invitation', names: "You're invited" });
	});

	it('uses English text and leaves out text only in another script', () => {
		const c = content();
		c.hosts.partner1.name = { te: 'మీరా', en: 'Meera' };
		c.hosts.partner2 = { name: { te: 'కార్తీక్' } };
		expect(ogText(c).names).toBe('Meera');
		c.hosts.partner1.name = { te: 'మీరా' };
		expect(ogText(c).names).toBe("You're invited");
	});

	it('shrinks long names but keeps them readable', () => {
		expect(namesSize('Meera & Karthik', 100)).toBe(100);
		const long = namesSize('Venkata Lakshmi Narasimha & Sai Sri Lakshmi Priyanka', 100);
		expect(long).toBeLessThan(60);
		expect(long).toBeGreaterThanOrEqual(52);
	});

	it('loads only the fonts a template uses', () => {
		expect(ogCard(content(), design).fonts.sort()).toEqual(['cormorant', 'cormorant-italic', 'pinyon']);
		expect(ogCard(content(), designSchema.parse({ template: 'traditional' })).fonts.sort()).toEqual(['cinzel', 'cormorant', 'yatra']);
	});

	it('changes version when what the card shows changes', () => {
		const v = ogVersion(content(), design);
		expect(ogVersion(content(), design)).toBe(v);
		expect(ogVersion(content(), { ...design, palette: 'jasmine' })).not.toBe(v);
		const later = content();
		later.events[0].date = '2027-02-14';
		expect(ogVersion(later, design)).not.toBe(v);
	});
});
