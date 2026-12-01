<script lang="ts">
	import { tick } from 'svelte';
	import { CALENDAR_MENU_EDGE, calendarMenuAnchor, calendarMenuPlacement } from './calendar-menu-placement.ts';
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
	let phone = $state(false);
	let topLayer = $state(false);
	let placement = $state<ReturnType<typeof calendarMenuPlacement>>();
	const panelId = $derived(`cal-${filename}`);
	let pointerInside = false;

	const phoneQuery = '(max-width: 40rem)';

	// Follow the visible viewport and the trigger while the calendar choices are open on a phone.
	$effect(() => {
		if (!open || !phone) return;
		let frame = requestAnimationFrame(followTrigger);
		function followTrigger() {
			placePhonePanel();
			if (open && phone) frame = requestAnimationFrame(followTrigger);
		}
		return () => cancelAnimationFrame(frame);
	});

	function close(returnFocus = false) {
		open = false;
		phone = false;
		topLayer = false;
		placement = undefined;
		panel?.style.removeProperty('max-width');
		pointerInside = false;
		if (returnFocus) trigger?.focus();
	}

	async function toggle() {
		if (open) {
			close();
			return;
		}
		phone = window.matchMedia(phoneQuery).matches;
		topLayer = phone && typeof panel?.showPopover === 'function';
		open = true;
		// The panel must have its popover attribute and be visible before entering the top layer.
		await tick();
		if (!open || !phone || !panel?.isConnected) return;
		if (topLayer) panel.showPopover();
		placePhonePanel();
	}

	function placePhonePanel() {
		if (!open || !phone || !trigger || !panel) return;
		const clientAnchor = trigger.getBoundingClientRect();
		const visual = window.visualViewport;
		const anchor = visual ? calendarMenuAnchor(clientAnchor, document.documentElement.getBoundingClientRect(), visual) : clientAnchor;
		const viewport = {
			left: visual?.offsetLeft ?? 0,
			top: visual?.offsetTop ?? 0,
			width: visual?.width ?? document.documentElement.clientWidth,
			height: visual?.height ?? window.innerHeight
		};
		if (
			anchor.bottom <= viewport.top ||
			anchor.top >= viewport.top + viewport.height ||
			anchor.right <= viewport.left ||
			anchor.left >= viewport.left + viewport.width
		) {
			close();
			return;
		}
		const maxWidth = `${Math.max(0, Math.floor(viewport.width - 2 * CALENDAR_MENU_EDGE))}px`;
		if (panel.style.maxWidth !== maxWidth) panel.style.maxWidth = maxWidth;
		const box = panel.getBoundingClientRect();
		const height = Math.max(box.height, panel.scrollHeight + panel.offsetHeight - panel.clientHeight);
		const next = calendarMenuPlacement(anchor, { width: box.width, height }, viewport);
		if (!topLayer) next.left -= anchor.left;
		if (placement?.left !== next.left || placement.top !== next.top || placement.above !== next.above || placement.maxHeight !== next.maxHeight) {
			placement = next;
		}
	}

	function onResize() {
		if (!open) return;
		if (phone !== window.matchMedia(phoneQuery).matches) close();
		else placePhonePanel();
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

	function closeOutside(e: Event) {
		if (open && root && !root.contains(e.target as Node)) close();
	}
</script>

<!-- Reset the press flag wherever the press ends (release may happen outside, or be swallowed by a context menu). -->
<svelte:window
	onclick={closeOutside}
	onpointerdown={(event) => {
		if (phone) closeOutside(event);
	}}
	onresize={onResize}
	onpointerup={() => setTimeout(() => (pointerInside = false))}
	onpointercancel={() => (pointerInside = false)}
	oncontextmenu={() => (pointerInside = false)}
/>

<div
	class="cal"
	data-calendar-fallback={open && phone && !topLayer ? '' : undefined}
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
	<ul
		class="panel"
		class:phone
		class:above={placement?.above}
		id={panelId}
		bind:this={panel}
		hidden={!open}
		popover={topLayer ? 'manual' : undefined}
		style:--cal-left={placement ? `${placement.left}px` : undefined}
		style:--cal-top={placement ? `${placement.top}px` : undefined}
		style:--cal-height={placement ? `${placement.maxHeight}px` : undefined}
	>
		<li>
			<a href={googleCalendarUrl(entry)} target="_blank" rel="noopener noreferrer" onclick={() => close()}
				><GoogleLogoIcon size={16} /> <span class="option-label">{ui('googleCalendar', lang)}</span></a
			>
		</li>
		<li>
			<button type="button" onclick={downloadIcs}>
				<DownloadSimpleIcon size={16} /> <span class="option-label">{ui('appleCalendar', lang)}</span>
			</button>
		</li>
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
	/* Event reveal transforms form a separate stacking context in the fallback. */
	:global(li[data-reveal]:has([data-calendar-fallback])) {
		position: relative;
		z-index: 71;
	}
	.panel.phone {
		left: var(--cal-left, 0px);
		z-index: 71;
		width: min(15rem, calc(100vw - 2rem));
		min-width: 0;
		max-height: var(--cal-height, calc(100dvh - 2rem));
		overflow-y: auto;
		container-type: inline-size;
	}
	.panel.phone.above {
		top: auto;
		bottom: calc(100% + 6px);
	}
	.panel.phone[popover] {
		position: fixed;
		inset: var(--cal-top, 1rem) auto auto var(--cal-left, 1rem);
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
	.panel.phone .option-label {
		min-inline-size: 0;
		overflow-wrap: anywhere;
	}
	@container (max-width: 8rem) {
		.panel.phone :is(a, button) {
			padding-inline: 0.35rem;
		}
		.panel.phone :global(svg) {
			display: none;
		}
	}
	.panel a:hover,
	.panel button:hover,
	.panel a:focus-visible,
	.panel button:focus-visible {
		background: var(--inv-hover, rgb(255 255 255 / 0.08));
		outline: 1px solid var(--inv-accent);
	}
</style>
