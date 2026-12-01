import { describe, expect, it } from 'vitest';
import { mailtoHref, smsHref } from './share.ts';

const message = 'Come celebrate & dance 🎉\nతెలుగు\nhttps://example.com/invitation?a=1&b=2';

describe('invitation composer links', () => {
	it('encodes a text message with no recipient', () => {
		const href = smsHref(message);
		expect(href).toMatch(/^sms:\?&body=Come%20celebrate%20%26%20dance%20%F0%9F%8E%89%0A/);
		const params = new URL(href).searchParams;
		expect([...params]).toEqual([['body', message]]);
	});

	it('encodes the subject and multiline email body separately', () => {
		const href = mailtoHref('తెలుగు & friends 🎉', message);
		expect(href).toMatch(/^mailto:\?subject=/);
		expect(href).toContain('%0D%0A');
		expect([...new URL(href).searchParams]).toEqual([
			['subject', 'తెలుగు & friends 🎉'],
			['body', message.replaceAll('\n', '\r\n')]
		]);
	});

	it('keeps the subject on one line and preserves body line breaks', () => {
		const params = new URL(mailtoHref('Liora\n& Tavin', 'First\r\nSecond\rThird\nFourth')).searchParams;
		expect(params.get('subject')).toBe('Liora & Tavin');
		expect(params.get('body')).toBe('First\r\nSecond\r\nThird\r\nFourth');
	});
});
