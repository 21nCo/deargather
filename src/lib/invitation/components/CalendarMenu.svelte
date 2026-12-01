<script lang="ts">
	import { tick } from 'svelte';
	import { googleCalendarUrl, icsFile, type CalendarEntry } from '../calendar.ts';
	import { ui } from '../i18n.ts';
	import type { Lang } from '../schema.ts';
	import CalendarPlusIcon from 'phosphor-svelte/lib/CalendarPlusIcon';
	import GoogleLogoIcon from 'phosphor-svelte/lib/GoogleLogoIcon';
	import DownloadSimpleIcon from 'phosphor-svelte/lib/DownloadSimpleIcon';

	let {
		entry,
		filename,
		lang,
		class: cls = ''
	}: { entry: CalendarEntry; filename: string; lang: Lang; class?: string } = $props();

	// A disclosure (button + list of options), not an ARIA menu.
	let open = $state(false);
	let root = $state<HTMLElement>();
	let trigger = $state<HTMLButtonElement>();
	let panel = $state<HTMLUListElement>();
	let topLayer = $state(false);
	const panelId = $derived(`cal-${filename}`);
	let pointerInside = false;

	function close(returnFocus = false) {
		open = false;
		topLayer = false;
		pointerInside = false;
		if (returnFocus) trigger?.focus();
	}

	async function toggle() {
		if (open) {
			close();
			return;
		}
		topLayer = window.matchMedia('(max-width: 40rem)').matches && typeof panel?.showPopover === 'function';
		open = true;
		// The panel must have its popover attribute and be visible before entering the top layer.
		await tick();
		if (open && topLayer && panel?.isConnected) panel.showPopover();
	}

	function downloadIcs() {
		const blob = new Blob([icsFile([entry])], { type: 'text/calendar;charset=utf-8' });
		const url = URL.createObjectURL(blob);
		const a = document.createElement('a');
		a.href = url;
		a.download = `${filename}.ics`;
		a.click();
		setTimeout(() => URL.revokeObjectURL(url), 1000);
		close(true);
	}

	function onWindowClick(e: MouseEvent) {
		if (open && root && !root.contains(e.target as Node)) close();
	}
</script>

<!-- Reset the press flag wherever the press ends (release may happen outside, or be swallowed by a context menu). -->
<svelte:window
	onclick={onWindowClick}
	onpointerup={() => setTimeout(() => (pointerInside = false))}
	onpointercancel={() => (pointerInside = false)}
	oncontextmenu={() => (pointerInside = false)}
/>

<div
	class="cal"
	bind:this={root}
	onkeydown={(e) => {
		if (open && e.key === 'Escape') {
			e.stopPropagation();
			close(true);
		}
	}}
	onfocusout={(e) => {
		// Close when focus leaves the component, including to browser UI (relatedTarget null).
		// Exception: a pointer press inside (Safari doesn't focus clicked buttons/links, so
		// relatedTarget is null there too); that click then runs and closes the panel itself.
		const next = e.relatedTarget as Node | null;
		if (!open || !root || pointerInside) return;
		if (!next || !root.contains(next)) close();
	}}
	onpointerdown={() => (pointerInside = true)}
	role="presentation"
>
	<button
		type="button"
		class={cls}
		bind:this={trigger}
		aria-expanded={open}
		aria-controls={panelId}
		onclick={toggle}
	>
		<CalendarPlusIcon size={16} />
		{ui('addToCalendar', lang)}
	</button>
	<ul class="panel" id={panelId} bind:this={panel} hidden={!open} popover={topLayer ? 'manual' : undefined}>
		<li>
			<a href={googleCalendarUrl(entry)} target="_blank" rel="noopener noreferrer" onclick={() => close()}
				><GoogleLogoIcon size={16} /> {ui('googleCalendar', lang)}</a
			>
		</li>
		<li><button type="button" onclick={downloadIcs}><DownloadSimpleIcon size={16} /> {ui('appleCalendar', lang)}</button></li>
	</ul>
</div>

<style>
	.cal {
		position: relative;
		display: inline-block;
	}
	.panel {
		position: absolute;
		z-index: 20;
		left: 0;
		top: calc(100% + 6px);
		min-width: 13rem;
		display: grid;
		padding: 0.35rem;
		margin: 0;
		list-style: none;
		border-radius: var(--inv-card-radius, 0.75rem);
		border: 1px solid var(--inv-line);
		background: var(--inv-menu-bg, #111);
		box-shadow: 0 18px 40px rgb(0 0 0 / 0.35);
	}
	.panel[hidden] {
		display: none;
	}
	@media (max-width: 40rem) {
		.panel {
			position: fixed;
			inset: auto max(1rem, env(safe-area-inset-right)) max(1rem, env(safe-area-inset-bottom)) max(1rem, env(safe-area-inset-left));
			z-index: 46;
			min-width: 0;
			max-width: 24rem;
			max-height: calc(100dvh - 2rem);
			margin-inline: auto;
			overflow-y: auto;
		}
	}
	/* A touch-opened popover stays viewport-bound if the window is resized while it is open. */
	@media (width > 40rem) {
		.panel[popover] {
			position: fixed;
			inset: auto 1rem 1rem;
			max-width: 24rem;
			margin-inline: auto;
		}
	}
	.panel a,
	.panel button {
		all: unset;
		box-sizing: border-box;
		display: flex;
		align-items: center;
		gap: 0.5rem;
		width: 100%;
		cursor: pointer;
		padding: 0.6rem 0.8rem;
		border-radius: var(--inv-card-radius, 0.5rem);
		font-size: 0.9rem;
		color: var(--inv-ink);
	}
	.panel a:hover,
	.panel button:hover,
	.panel a:focus-visible,
	.panel button:focus-visible {
		background: var(--inv-hover, rgb(255 255 255 / 0.08));
		outline: 1px solid var(--inv-accent);
	}
</style>
