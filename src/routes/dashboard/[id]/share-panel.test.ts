import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import SharePanel from './SharePanel.svelte';

const props = {
	url: 'https://example.com/liora-weds-tavin',
	slug: 'liora-weds-tavin',
	message: 'Come celebrate!\nhttps://example.com/liora-weds-tavin',
	image: '/liora-weds-tavin/og.png',
	title: 'Liora & Tavin',
	linkCopied: false,
	copyLink: async () => {}
};

describe('invitation share panel', () => {
	it('puts text message, email and copy link before WhatsApp for US invitations', () => {
		const { body } = render(SharePanel, { props: { ...props, region: 'US' } });
		expect(body).toMatch(/Text message[\s\S]*Email[\s\S]*Copy link[\s\S]*Share on WhatsApp[\s\S]*Copy message/);
	});

	it('keeps WhatsApp first for Indian invitations', () => {
		const { body } = render(SharePanel, { props: { ...props, region: 'IN' } });
		expect(body).toMatch(/Share on WhatsApp[\s\S]*Text message[\s\S]*Email[\s\S]*Copy link[\s\S]*Copy message/);
	});
});
