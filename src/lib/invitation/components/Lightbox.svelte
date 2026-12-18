<script lang="ts">
	import type { Asset } from '../schema.ts';
	import { ui } from '../i18n.ts';
	import { responsiveImage } from '../../templates/shared/responsive.ts';
	import type { Lang } from '../schema.ts';
	import XIcon from 'phosphor-svelte/lib/XIcon';
	import CaretLeftIcon from 'phosphor-svelte/lib/CaretLeftIcon';
	import CaretRightIcon from 'phosphor-svelte/lib/CaretRightIcon';

	let { images, index = $bindable<number | null>(null), lang }: { images: Asset[]; index: number | null; lang: Lang } =
		$props();

	let dialog: HTMLDialogElement;
	let startX = 0;

	$effect(() => {
		if (index != null && !dialog.open) dialog.showModal();
		if (index == null && dialog.open) dialog.close();
	});

	const step = (d: number) => {
		if (index == null) return;
		index = (index + d + images.length) % images.length;
	};
</script>

<dialog
	bind:this={dialog}
	onclose={() => (index = null)}
	onkeydown={(e) => {
		if (e.key === 'ArrowRight') step(1);
		if (e.key === 'ArrowLeft') step(-1);
	}}
	ontouchstart={(e) => (startX = e.touches[0].clientX)}
	ontouchend={(e) => {
		const dx = e.changedTouches[0].clientX - startX;
		if (Math.abs(dx) > 50) step(dx < 0 ? 1 : -1);
	}}
	onclick={(e) => e.target === dialog && dialog.close()}
>
	{#if index != null}
		<!-- Same copies as the gallery photo (drawn at most the viewport's width), so an opened photo is usually loaded already. -->
		<img {...responsiveImage(images[index].src)} src={images[index].src} alt={images[index].alt ?? ''} />
		<button type="button" class="close" aria-label={ui('close', lang)} onclick={() => dialog.close()}><XIcon size={22} /></button>
		{#if images.length > 1}
			<button type="button" class="nav prev" aria-label={ui('previous', lang)} onclick={() => step(-1)}><CaretLeftIcon size={24} /></button>
			<button type="button" class="nav next" aria-label={ui('next', lang)} onclick={() => step(1)}><CaretRightIcon size={24} /></button>
			<p class="count">{index + 1} / {images.length}</p>
		{/if}
	{/if}
</dialog>

<style>
	dialog {
		width: 100vw;
		height: 100dvh;
		max-width: none;
		max-height: none;
		margin: 0;
		padding: 0;
		border: 0;
		background: rgb(0 0 0 / 0.94);
		color: #fff;
	}
	dialog::backdrop {
		background: rgb(0 0 0 / 0.8);
	}
	img {
		position: absolute;
		inset: 0;
		margin: auto;
		max-width: 94vw;
		max-height: 86dvh;
		object-fit: contain;
	}
	button {
		position: absolute;
		display: grid;
		place-items: center;
		border: 0;
		background: rgb(255 255 255 / 0.08);
		color: #fff;
		border-radius: 999px;
		width: 2.75rem;
		height: 2.75rem;
		font-size: 1.6rem;
		line-height: 1;
		cursor: pointer;
	}
	.close {
		top: 1rem;
		right: 1rem;
	}
	.nav {
		top: 50%;
		translate: 0 -50%;
	}
	.prev {
		left: 0.75rem;
	}
	.next {
		right: 0.75rem;
	}
	.count {
		position: absolute;
		bottom: 1rem;
		width: 100%;
		text-align: center;
		font-size: 0.8rem;
		opacity: 0.7;
	}
</style>
