<script lang="ts">
	import Button from '#lib/ui/Button.svelte';
	import { qrPath, qrSvg } from '#lib/qr.ts';
	import { mailtoHref, smsHref, whatsappHref } from '#lib/invitation/share.ts';
	import type { Region } from '#lib/invitation/schema.ts';
	import WhatsappLogoIcon from 'phosphor-svelte/lib/WhatsappLogoIcon';
	import DeviceMobileIcon from 'phosphor-svelte/lib/DeviceMobileIcon';
	import EnvelopeSimpleIcon from 'phosphor-svelte/lib/EnvelopeSimpleIcon';
	import CopyIcon from 'phosphor-svelte/lib/CopyIcon';
	import CheckIcon from 'phosphor-svelte/lib/CheckIcon';
	import ShareNetworkIcon from 'phosphor-svelte/lib/ShareNetworkIcon';
	import DownloadSimpleIcon from 'phosphor-svelte/lib/DownloadSimpleIcon';
	import ChatCircleTextIcon from 'phosphor-svelte/lib/ChatCircleTextIcon';
	import QrCodeIcon from 'phosphor-svelte/lib/QrCodeIcon';
	import ImageIcon from 'phosphor-svelte/lib/ImageIcon';

	let {
		url,
		slug,
		message: initial,
		image,
		title,
		region,
		linkCopied,
		copyLink
	}: {
		url: string;
		slug: string;
		message: string;
		image: string;
		title: string;
		region: Region;
		linkCopied: boolean;
		copyLink: () => Promise<void>;
	} = $props();

	// The host can edit the message before sending; it resets when the published version changes.
	let message = $derived(initial);
	let copied = $state(false);
	let canShare = $state(false);
	$effect(() => {
		canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
	});

	const qr = $derived(qrPath(url));

	async function copyMessage() {
		try {
			await navigator.clipboard.writeText(message);
			copied = true;
			setTimeout(() => (copied = false), 2000);
		} catch {
			copied = false;
		}
	}

	async function shareElsewhere() {
		try {
			await navigator.share({ text: message });
		} catch {
			// Cancelled, or the browser refused; nothing to do.
		}
	}

	function save(blob: Blob, name: string) {
		const href = URL.createObjectURL(blob);
		const a = Object.assign(document.createElement('a'), { href, download: name });
		a.click();
		setTimeout(() => URL.revokeObjectURL(href), 1000);
	}

	function downloadSvg() {
		save(new Blob([qrSvg(qr)], { type: 'image/svg+xml' }), `${slug}-qr.svg`);
	}

	let pngFailed = $state(false);

	async function downloadPng() {
		const px = 1024;
		const img = new Image();
		img.src = URL.createObjectURL(new Blob([qrSvg(qr, px)], { type: 'image/svg+xml' }));
		pngFailed = false;
		try {
			await img.decode();
			const canvas = Object.assign(document.createElement('canvas'), { width: px, height: px });
			const ctx = canvas.getContext('2d');
			if (!ctx) throw new Error('no canvas');
			ctx.imageSmoothingEnabled = false;
			ctx.drawImage(img, 0, 0, px, px);
			const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
			if (!blob) throw new Error('no image');
			save(blob, `${slug}-qr.png`);
		} catch {
			pngFailed = true;
		} finally {
			URL.revokeObjectURL(img.src);
		}
	}
</script>

{#snippet whatsappAction()}
	<Button href={whatsappHref(message)} target="_blank" rel="noopener" variant={region === 'IN' ? 'primary' : 'secondary'} icon={WhatsappLogoIcon}>
		Share on WhatsApp
	</Button>
{/snippet}

<section class="mt-6 rounded-2xl border border-line bg-card p-5" aria-labelledby="send-h">
	<h2 id="send-h" class="ed-label flex items-center gap-2"><ChatCircleTextIcon size={16} /> Send to guests</h2>

	<div class="mt-3 grid gap-6 md:grid-cols-[1fr_auto]">
		<div class="min-w-0">
			<label class="ed-hint" for="share-message">Message (you can edit it before sending)</label>
			<textarea id="share-message" bind:value={message} rows="5" class="ed-input mt-1.5 w-full resize-y leading-relaxed"></textarea>
			<div class="mt-3 flex flex-wrap gap-2">
				{#if region === 'IN'}{@render whatsappAction()}{/if}
				<Button href={smsHref(message)} variant={region === 'US' ? 'primary' : 'secondary'} icon={DeviceMobileIcon}>Text message</Button>
				<Button href={mailtoHref(title, message)} icon={EnvelopeSimpleIcon}>Email</Button>
				<Button icon={linkCopied ? CheckIcon : CopyIcon} onclick={copyLink}>{linkCopied ? 'Link copied' : 'Copy link'}</Button>
				{#if region === 'US'}{@render whatsappAction()}{/if}
				<Button icon={copied ? CheckIcon : CopyIcon} onclick={copyMessage}>{copied ? 'Copied' : 'Copy message'}</Button>
				{#if canShare}
					<Button icon={ShareNetworkIcon} onclick={shareElsewhere}>More apps</Button>
				{/if}
			</div>
		</div>

		<figure class="flex flex-col items-center gap-2">
			<figcaption class="ed-hint flex items-center gap-1.5 self-start md:self-center"><QrCodeIcon size={16} /> QR code for cards and posters</figcaption>
			<svg
				viewBox="0 0 {qr.size} {qr.size}"
				shape-rendering="crispEdges"
				class="size-44 rounded-xl border border-line"
				role="img"
				aria-label="QR code that opens {url}"
			>
				<rect width={qr.size} height={qr.size} fill="#fff" />
				<path d={qr.d} fill="#000" />
			</svg>
			<div class="flex gap-2">
				<Button size="sm" icon={DownloadSimpleIcon} onclick={downloadPng}>PNG</Button>
				<Button size="sm" icon={DownloadSimpleIcon} onclick={downloadSvg}>SVG</Button>
			</div>
			{#if pngFailed}<p class="max-w-44 text-center text-sm text-danger" role="alert">This browser couldn't make the PNG. Download the SVG instead.</p>{/if}
		</figure>
	</div>

	<div class="mt-6 border-t border-line pt-4">
		<p class="ed-hint flex items-center gap-1.5"><ImageIcon size={16} /> How the link looks in chats</p>
		<img
			src={image}
			alt="Link preview card for this invitation"
			width="1200"
			height="630"
			loading="lazy"
			class="mt-2 aspect-[1200/630] w-full max-w-md rounded-xl border border-line bg-paper object-cover"
		/>
		<p class="ed-hint mt-1.5">WhatsApp and other apps show this card with your link. Apps keep a copy for a while, so changes can take time to appear in chats where the link was already sent.</p>
	</div>
</section>
