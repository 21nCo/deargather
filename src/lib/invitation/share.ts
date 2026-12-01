import type { InvitationContent, Occasion } from './schema.ts';
import { locale, occasionHeading, tx } from './i18n.ts';
import { formatEventDate, mainEvent } from './time.ts';
import { venueCity } from './venue.ts';

const shareHeadings: Partial<Record<Occasion, string>> = {
	wedding: "You're invited to the wedding of",
	engagement: "You're invited to the engagement of",
	celebration: "You're invited to celebrate with"
};

const shareWithoutName: Partial<Record<Occasion, string>> = {
	birthday: "You're invited to a birthday celebration",
	'baby-shower': 'Please join us for a baby shower',
	'bridal-shower': 'Please join us for a bridal shower',
	graduation: 'Join us for a graduation celebration'
};

/**
 * The message a host sends with the link (WhatsApp and other apps), in the invitation's
 * default language for names and English for the sentence around them. The host can edit it.
 */
export function shareMessage(c: InvitationContent, url: string): string {
	const def = c.languages.default;
	const names = [tx(c.hosts.partner1.name, def), c.hosts.partner2 ? tx(c.hosts.partner2.name, def) : '']
		.map((s) => s.trim())
		.filter(Boolean)
		.join(' & ');
	const main = mainEvent(c);
	const venue = main?.venueId ? c.venues.find((v) => v.id === main.venueId) : undefined;
	const city = venue ? venueCity(tx(venue.city, 'en', def), tx(venue.address, 'en', def)) : '';
	const date = main ? formatEventDate(main, c.timezone, locale('en', c.region)) : '';

	const heading = shareHeadings[c.occasion] ?? occasionHeading(c.occasion, 'en');
	const when = [date && `on ${date}`, city && `in ${city}`].filter(Boolean).join(' ');
	const introduction = names ? `${heading} ${names}` : shareWithoutName[c.occasion] ?? "You're invited";
	const line = [introduction, when].filter(Boolean).join(' ') + '.';
	return `${line}\n\nOpen the invitation: ${url}`;
}

/** wa.me opens WhatsApp (app or web) with the message ready to send to any chat. */
export function whatsappHref(message: string): string {
	return `https://wa.me/?text=${encodeURIComponent(message)}`;
}

/** Opens a text-message composer with no recipient selected. */
export function smsHref(message: string): string {
	return `sms:?&body=${encodeURIComponent(message)}`;
}

/** Opens an email composer with no recipient selected. */
export function mailtoHref(title: string, message: string): string {
	// RFC 6068 uses CRLF in the body and discourages line breaks in header fields.
	const subject = title.replace(/[\r\n]+/g, ' ');
	const body = message.replace(/\r\n|\r|\n/g, '\r\n');
	return `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
