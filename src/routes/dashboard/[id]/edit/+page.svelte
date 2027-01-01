<script module lang="ts">
	import { tick } from 'svelte';

	export async function openEditorField(open: () => void, id: string) {
		open();
		await tick();
		document.getElementById(id)?.focus();
	}
</script>

<script lang="ts">
	import LText from '#lib/editor/LText.svelte';
	import Section from '#lib/editor/Section.svelte';
	import PhotoField from '#lib/editor/PhotoField.svelte';
	import ThemeFields from '#lib/editor/ThemeFields.svelte';
	import Button from '#lib/ui/Button.svelte';
	import Checkbox from '#lib/ui/Checkbox.svelte';
	import FileInput from '#lib/ui/FileInput.svelte';
	import IconButton from '#lib/ui/IconButton.svelte';
	import Input from '#lib/ui/Input.svelte';
	import Radio from '#lib/ui/Radio.svelte';
	import Select from '#lib/ui/Select.svelte';
	import Tooltip from '#lib/ui/Tooltip.svelte';
	import ArrowLeftIcon from 'phosphor-svelte/lib/ArrowLeftIcon';
	import ArrowRightIcon from 'phosphor-svelte/lib/ArrowRightIcon';
	import ArrowUpIcon from 'phosphor-svelte/lib/ArrowUpIcon';
	import ArrowDownIcon from 'phosphor-svelte/lib/ArrowDownIcon';
	import TrashIcon from 'phosphor-svelte/lib/TrashIcon';
	import PlusIcon from 'phosphor-svelte/lib/PlusIcon';
	import CircleNotchIcon from 'phosphor-svelte/lib/CircleNotchIcon';
	import CheckCircleIcon from 'phosphor-svelte/lib/CheckCircleIcon';
	import WarningCircleIcon from 'phosphor-svelte/lib/WarningCircleIcon';
	import ArrowClockwiseIcon from 'phosphor-svelte/lib/ArrowClockwiseIcon';
	import CheckIcon from 'phosphor-svelte/lib/CheckIcon';
	import PencilSimpleIcon from 'phosphor-svelte/lib/PencilSimpleIcon';
	import DeviceMobileIcon from 'phosphor-svelte/lib/DeviceMobileIcon';
	import TranslateIcon from 'phosphor-svelte/lib/TranslateIcon';
	import HeartIcon from 'phosphor-svelte/lib/HeartIcon';
	import UserIcon from 'phosphor-svelte/lib/UserIcon';
	import UserMinusIcon from 'phosphor-svelte/lib/UserMinusIcon';
	import UserPlusIcon from 'phosphor-svelte/lib/UserPlusIcon';
	import ImagesIcon from 'phosphor-svelte/lib/ImagesIcon';
	import MusicNotesIcon from 'phosphor-svelte/lib/MusicNotesIcon';
	import UploadSimpleIcon from 'phosphor-svelte/lib/UploadSimpleIcon';
	import HandsPrayingIcon from 'phosphor-svelte/lib/HandsPrayingIcon';
	import CalendarDotsIcon from 'phosphor-svelte/lib/CalendarDotsIcon';
	import GlobeHemisphereEastIcon from 'phosphor-svelte/lib/GlobeHemisphereEastIcon';
	import MapPinIcon from 'phosphor-svelte/lib/MapPinIcon';
	import StarIcon from 'phosphor-svelte/lib/StarIcon';
	import BookOpenTextIcon from 'phosphor-svelte/lib/BookOpenTextIcon';
	import PhoneIcon from 'phosphor-svelte/lib/PhoneIcon';
	import EnvelopeSimpleOpenIcon from 'phosphor-svelte/lib/EnvelopeSimpleOpenIcon';
	import PaletteIcon from 'phosphor-svelte/lib/PaletteIcon';
	import ArrowSquareOutIcon from 'phosphor-svelte/lib/ArrowSquareOutIcon';
	import { MUSIC_MAX_BYTES, preparePhoto, uploadMedia, UploadTracker } from '#lib/editor/upload.ts';
	import { timeZoneKey } from '#lib/editor/time-zone-links.ts';
	import { OCCASION_LABELS } from '#lib/invitation/i18n.ts';
	import { issueLabel, move, newEvent, newVenue, removeVenue, toLocalizedObjects } from '#lib/invitation/edit.ts';
	import { EVENT_KINDS, INVOCATIONS, isCoupleOccasion, LANGUAGES, OCCASIONS, type InvitationContent, type Lang, type TemplateId } from '#lib/invitation/schema.ts';
	import { browserTimeZone } from '#lib/invitation/time.ts';
	import { TEMPLATES, paletteOf } from '#lib/templates/registry.ts';
	import { onMount, untrack } from 'svelte';
	import { beforeNavigate, goto } from '$app/navigation';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	// ---------- editable state ----------
	// The page's `data` is only the starting point; edits live here and autosave.
	// svelte-ignore state_referenced_locally
	let content = $state<InvitationContent>(toLocalizedObjects(structuredClone(data.content)));
	// Set once, by stored text in any language or by the host's button, so emptying the field never hides it.
	// svelte-ignore state_referenced_locally
	let blessingsShown = $state(Object.values(content.families?.blessings ?? {}).some((text) => text?.trim()));
	const couple = $derived(isCoupleOccasion(content.occasion));
	const hostsLabel = $derived(couple ? 'The couple' : "Who we're celebrating");
	const firstLabel = $derived(couple ? 'Partner 1' : 'First person');
	const secondLabel = $derived(couple ? 'Partner 2' : 'Second person');
	/** The label inside a sentence, e.g. "Add partner 2". */
	const inSentence = (label: string) => label.toLowerCase();
	// svelte-ignore state_referenced_locally
	let design = $state(structuredClone(data.design));

	/** Palettes belong to a template: switching templates drops a palette the new one doesn't have. */
	function chooseTemplate(id: TemplateId) {
		design.template = id;
		if (!TEMPLATES[id].palettes.some((p) => p.id === design.palette)) design.palette = undefined;
	}
	// svelte-ignore state_referenced_locally
	let title = $state(data.title);
	// svelte-ignore state_referenced_locally
	let baseUpdatedAt = $state(data.updatedAt);
	// svelte-ignore state_referenced_locally
	let editLang = $state<Lang>(data.content.languages.default);

	const def = $derived(content.languages.default);
	const langs = $derived(content.languages.available);
	$effect(() => {
		if (!langs.includes(editLang)) editLang = def;
	});

	// ---------- autosave ----------
	// saved: server matches the editor. pending: a save is scheduled. saving: request in flight.
	// invalid: server rejected the content (issues shown). conflict: newer draft saved elsewhere.
	// error: network/5xx, retried automatically. failed: needs the host (signed out, deleted, too large).
	type Status = 'saved' | 'pending' | 'saving' | 'invalid' | 'conflict' | 'error' | 'failed';
	type Issue = { path: (string | number)[]; message: string };
	let status = $state<Status>('saved');
	let issues = $state<Issue[]>([]);
	let failure = $state('');
	// Only a deleted invitation is final; signed-out or too-large saves resume after a fix.
	let finalFailure = $state(false);
	// Saves whose outcome is unknown (network error, 5xx, unreadable reply) may have been applied.
	// Until a save is confirmed again, the editor is not "saved".
	let unconfirmed = false;
	// Every save from this tab carries this id, so a later 409 can tell whether the newer
	// version on the server was written by this tab (then this tab simply saves again).
	const tabId = crypto.randomUUID();
	let saveSeq = 0;
	// svelte-ignore state_referenced_locally
	let lastSaved = JSON.stringify({ title: data.title, content: $state.snapshot(content), design: data.design });
	let timer: ReturnType<typeof setTimeout> | undefined;
	let inFlight: Promise<void> | null = null;
	let destroyed = false;

	const snapshot = () => JSON.stringify({ title, content: $state.snapshot(content), design: $state.snapshot(design) });
	const dirty = () => snapshot() !== lastSaved || unconfirmed;
	const blocked = () => status === 'conflict' || (status === 'failed' && finalFailure);

	function schedule(ms = 900) {
		clearTimeout(timer);
		if (!destroyed) timer = setTimeout(() => void save(), ms);
	}

	async function send(body: string): Promise<void> {
		status = 'saving';
		const saveId = `${tabId}.${++saveSeq}`;
		type Reply = { updatedAt?: string; issues?: Issue[]; lastSaveId?: string | null };
		let res: Response;
		let json: Reply | null;
		try {
			res = await fetch(`/api/invitations/${data.id}`, {
				method: 'PUT',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ ...JSON.parse(body), baseUpdatedAt, saveId })
			});
			json = (await res.json().catch(() => null)) as Reply | null;
		} catch {
			unconfirmed = true;
			issues = [];
			status = 'error';
			return;
		}
		if (res.status !== 422) issues = [];
		if (res.ok && json?.updatedAt) {
			baseUpdatedAt = json.updatedAt;
			lastSaved = body;
			unconfirmed = false;
			status = 'saved';
		} else if (res.status === 422 && json) {
			issues = json.issues ?? [];
			status = 'invalid';
		} else if (res.status === 409 && json?.updatedAt) {
			if (json.lastSaveId?.startsWith(`${tabId}.`)) {
				// The newer version is one of this tab's own saves (its reply was lost):
				// build on it and send what is on screen now.
				baseUpdatedAt = json.updatedAt;
				unconfirmed = true;
				status = 'pending';
			} else status = 'conflict';
		} else if (res.ok || res.status >= 500 || !json) {
			// Unknown outcome: success without a version, server error, or unreadable reply.
			unconfirmed = true;
			status = 'error';
		} else {
			status = 'failed';
			finalFailure = res.status === 404 || res.status === 403;
			failure =
				res.status === 401
					? 'You were signed out. Sign in again in another tab, then choose Try again. Your edits here are kept.'
					: res.status === 404
						? 'This invitation no longer exists.'
						: res.status === 413
							? 'The invitation is too large to save. Shorten some text and it will save again.'
							: `Saving failed (${res.status}). Reload the page to continue.`;
		}
	}

	function retryNow() {
		if (status === 'failed' && !finalFailure) status = 'pending';
		void save();
	}

	/** Save now if there is anything unsaved; waits for a save already in flight. */
	async function save(): Promise<void> {
		clearTimeout(timer);
		if (inFlight) return inFlight;
		if (blocked()) return;
		// Signed-out or too-large: an edit or Try again starts a fresh attempt.
		if (status === 'failed') status = 'pending';
		const body = snapshot();
		if (body === lastSaved && !unconfirmed) {
			status = 'saved';
			issues = [];
			return;
		}
		inFlight = send(body);
		await inFlight;
		inFlight = null;
		if (destroyed || blocked()) return;
		// Edits made while the request was in flight (or after a stale 422), or a resend after
		// recovering from a lost reply, are saved next.
		if (status === 'pending' || (dirty() && snapshot() !== body)) {
			if (status !== 'error') status = 'pending';
			schedule();
		} else if (status === 'error') schedule(5000);
	}

	// Re-run only when the edited data changes (status is read untracked).
	$effect(() => {
		const body = snapshot();
		untrack(() => {
			if (blocked()) return;
			if (body === lastSaved && !unconfirmed) {
				// e.g. an invalid edit was undone: nothing left to save.
				if (!inFlight) {
					status = 'saved';
					issues = [];
				}
				return;
			}
			if (!inFlight) status = 'pending';
			schedule();
		});
	});

	// Stop timers when leaving the page.
	$effect(() => () => {
		destroyed = true;
		clearTimeout(timer);
		uploads.abort();
	});

	const unsafeToLeave = () => dirty() || status === 'saving' || status === 'conflict' || uploads.count > 0;

	$effect(() => {
		const warn = (e: BeforeUnloadEvent) => {
			// `leaving` is set once the host has already confirmed (e.g. Reload latest).
			if (!leaving && unsafeToLeave()) e.preventDefault();
		};
		window.addEventListener('beforeunload', warn);
		return () => window.removeEventListener('beforeunload', warn);
	});

	// In-app navigation (Done, Back, header links): save first; ask before dropping anything.
	let leaving = false;
	// Only one leave attempt at a time; the header says it's finishing so the page doesn't look stuck.
	let leaveInProgress = $state(false);
	beforeNavigate((nav) => {
		if (leaving || nav.willUnload) return;
		if (leaveInProgress) {
			nav.cancel();
			return;
		}
		if (!unsafeToLeave()) return;
		nav.cancel();
		const target = nav.to?.url;
		leaveInProgress = true;
		void (async () => {
			// Finish photo and music uploads first: their results become part of the draft.
			// A stalled upload can't hold the host here: after 20 s they are asked instead.
			await Promise.race([uploads.settled(), new Promise((r) => setTimeout(r, 20_000))]);
			// Keep saving until nothing is left to send (a save may already be running, and a
			// recovered lost reply schedules a resend). Bounded so a flapping network can't trap the host.
			for (let i = 0; i < 5 && !blocked() && unsafeToLeave(); i++) {
				if (status === 'invalid' || (status === 'failed' && !dirty())) break;
				await save();
				// A network error or a failure that needs the host won't be fixed by trying again now.
				if (status === 'error' || status === 'failed') break;
			}
			const ok = !unsafeToLeave() || confirm(uploads.count > 0 ? 'Photos or music are still uploading. Leave anyway?' : 'Some changes are not saved. Leave anyway?');
			leaveInProgress = false;
			if (ok && target) {
				leaving = true;
				await goto(target);
			}
		})();
	});

	function reloadLatest() {
		if (!dirty() || confirm('Reloading replaces your unsaved changes in this tab with the latest saved version. Continue?')) {
			leaving = true;
			location.reload();
		}
	}


	// ---------- photos and music ----------
	const uploads = new UploadTracker();
	let uploading = $state(0);
	uploads.onchange = (n) => (uploading = n);
	let galleryBusy = $state(0);
	let galleryErrors = $state<string[]>([]);
	let musicBusy = $state(false);
	let musicError = $state('');

	async function addGalleryPhotos(e: Event & { currentTarget: HTMLInputElement }) {
		const files = [...(e.currentTarget.files ?? [])].slice(0, Math.max(0, 40 - content.gallery.length));
		e.currentTarget.value = '';
		galleryErrors = [];
		galleryBusy = files.length;
		// One at a time keeps memory low on phones and keeps the chosen order.
		for (const file of files) {
			if (destroyed) return;
			try {
				const { src } = await uploads.track(
					(async () => uploadMedia(data.id, await preparePhoto(file), 'image', uploads.signal))()
				);
				if (!destroyed && content.gallery.length < 40) content.gallery.push({ src });
			} catch (err) {
				if ((err as Error).name === 'AbortError') return;
				galleryErrors = [...galleryErrors, `${file.name}: ${(err as Error).message}`];
			} finally {
				galleryBusy--;
			}
		}
	}

	async function uploadMusic(e: Event & { currentTarget: HTMLInputElement }) {
		const file = e.currentTarget.files?.[0];
		e.currentTarget.value = '';
		if (!file) return;
		musicError = '';
		if (file.size > MUSIC_MAX_BYTES) {
			musicError = 'Music must be under 12 MB.';
			return;
		}
		musicBusy = true;
		try {
			const { src } = await uploads.track(uploadMedia(data.id, file, 'audio', uploads.signal));
			// A new song needs its own title and credit (never show the previous artist's).
			if (!destroyed) content.music = { src };
		} catch (err) {
			if ((err as Error).name !== 'AbortError') musicError = (err as Error).message;
		} finally {
			musicBusy = false;
		}
	}

	// ---------- live preview ----------
	let frame = $state<HTMLIFrameElement>();
	// Bumped on every ready message so a reloaded preview gets the current draft again.
	let frameReady = $state(0);

	$effect(() => {
		const onMessage = (e: MessageEvent) => {
			if (e.origin === location.origin && e.source === frame?.contentWindow && e.data?.type === 'dg-preview-ready') {
				frameReady++;
			}
		};
		window.addEventListener('message', onMessage);
		return () => window.removeEventListener('message', onMessage);
	});

	$effect(() => {
		const message = {
			type: 'dg-preview',
			content: $state.snapshot(content),
			design: $state.snapshot(design),
			lang: editLang
		};
		if (frameReady > 0) frame?.contentWindow?.postMessage(message, location.origin);
	});

	let mobileTab = $state<'edit' | 'preview'>('edit');

	// ---------- helpers ----------
	/** Full-width dashed button that adds something to a list. */
	const addClass = 'h-auto! rounded-xl! border-dashed py-3! text-sm! text-muted! hover:text-ink!';
	/** A switch button that isn't the current choice. */
	const unselectedClass = 'text-muted! hover:text-ink!';
	const commonZones: Record<string, string> = {
		'America/New_York': 'Eastern Time - New York',
		'America/Chicago': 'Central Time - Chicago',
		'America/Denver': 'Mountain Time - Denver',
		'America/Phoenix': 'Arizona - Phoenix',
		'America/Los_Angeles': 'Pacific Time - Los Angeles',
		'America/Anchorage': 'Alaska - Anchorage',
		'Pacific/Honolulu': 'Hawaii - Honolulu',
		'Asia/Kolkata': 'India - Kolkata'
	};
	const commonLabels = new Map(Object.entries(commonZones).map(([zone, label]) => [timeZoneKey(zone), label]));
	const ianaZones = (() => {
		try {
			const byKey = new Map<string, string>();
			for (const zone of ['UTC', ...Intl.supportedValuesOf('timeZone')]) {
				const key = timeZoneKey(zone);
				if (!byKey.has(key) || key === zone.toLowerCase()) byKey.set(key, zone);
			}
			return [...byKey.values()];
		} catch {
			return ['UTC'];
		}
	})();
	let browserZone = $state<string>();
	onMount(() => {
		browserZone = browserTimeZone();
	});
	// Keep the option order stable while a host moves through the native select with arrow keys.
	const preferredZones = $derived(
		browserZone && timeZoneKey(browserZone) !== timeZoneKey(data.content.timezone)
			? [data.content.timezone, browserZone]
			: [data.content.timezone]
	);
	const preferredKeys = $derived(new Set(preferredZones.map(timeZoneKey)));
	const remainingCommonZones = $derived(Object.entries(commonZones).filter(([zone]) => !preferredKeys.has(timeZoneKey(zone))));
	const remainingIanaZones = $derived(ianaZones.filter((zone) => !commonLabels.has(timeZoneKey(zone)) && !preferredKeys.has(timeZoneKey(zone))));

	function toggleLang(l: Lang, on: boolean) {
		const list = content.languages.available;
		if (on && !list.includes(l)) list.push(l);
		if (!on && l !== content.languages.default) content.languages.available = list.filter((x) => x !== l);
	}

	function setMain(index: number) {
		content.events.forEach((e, i) => (e.main = i === index ? true : undefined));
	}

	function ensurePartner2() {
		content.hosts.partner2 ??= { name: {} };
	}

	const statusText: Record<Status, string> = {
		saved: 'All changes saved',
		pending: 'Saving soon…',
		saving: 'Saving…',
		invalid: 'Not saved: fix the items below',
		conflict: 'Changed in another tab',
		error: 'Not saved: retrying…',
		failed: 'Not saved'
	};
	type EventKind = (typeof EVENT_KINDS)[number];
	const kindLabel: Record<EventKind, string> = {
		engagement: 'Engagement',
		haldi: 'Haldi',
		mehendi: 'Mehendi',
		sangeet: 'Sangeet',
		wedding: 'Wedding',
		reception: 'Reception',
		'rehearsal-dinner': 'Rehearsal dinner',
		'cocktail-hour': 'Cocktail hour',
		brunch: 'Brunch',
		shower: 'Shower',
		birthday: 'Birthday',
		graduation: 'Graduation',
		ceremony: 'Ceremony',
		party: 'Party',
		other: 'Other'
	};
	// Events of one tradition get their own group; every other type is listed first.
	const southAsianKinds: readonly EventKind[] = ['haldi', 'mehendi', 'sangeet'];
	const generalKinds = EVENT_KINDS.filter((k) => !southAsianKinds.includes(k));
	const invocationLabel: Record<string, string> = {
		none: 'None',
		ganesha: 'Ganesha',
		om: 'Om',
		bismillah: 'Bismillah',
		'ik-onkar': 'Ik Onkar',
		cross: 'Cross',
		custom: 'Custom'
	};
	// An example line for each invocation, so the hint matches the faith the host picked.
	const invocationPlaceholder: Record<string, string> = {
		none: '',
		ganesha: '|| Sri Ganeshaya Namaha ||',
		om: 'ॐ',
		bismillah: 'Bismillahir Rahmanir Rahim',
		'ik-onkar': 'ੴ Ik Onkar',
		cross: 'With God’s grace',
		custom: 'A line of blessing in your own words'
	};
</script>

<svelte:head>
	<title>Edit · {title} · DearGather</title>
</svelte:head>

{#snippet itemTools(list: unknown[], i: number, noun: string, canRemove = true, onRemove?: () => void)}
	<div class="flex items-center gap-0.5">
		<IconButton icon={ArrowUpIcon} size="sm" label="Move {noun} {i + 1} up" disabled={i === 0} onclick={() => move(list, i, -1)} />
		<IconButton icon={ArrowDownIcon} size="sm" label="Move {noun} {i + 1} down" disabled={i === list.length - 1} onclick={() => move(list, i, 1)} />
		<IconButton icon={TrashIcon} size="sm" tone="danger" label="Remove {noun} {i + 1}" disabled={!canRemove} onclick={() => (onRemove ? onRemove() : list.splice(i, 1))} />
	</div>
{/snippet}

{#snippet addButton(label: string, disabled: boolean, onclick: () => void)}
	<Button block class={addClass} {disabled} {onclick}><PlusIcon size={16} /> {label}</Button>
{/snippet}

<!-- Editor toolbar -->
<div class="sticky top-0 z-30 -mx-4 mb-5 border-b border-line bg-paper/95 px-4 backdrop-blur">
	<div class="flex h-14 items-center gap-2">
		<Tooltip text="Back to invitation">
			<a href="/dashboard/{data.id}" class="inline-grid size-9 shrink-0 place-items-center rounded-full text-muted hover:bg-line/50 hover:text-ink" aria-label="Back to invitation"><ArrowLeftIcon size={18} /></a>
		</Tooltip>
		<span class="min-w-0 flex-1 truncate font-serif text-xl">{title}</span>
		<span class="flex shrink-0 items-center gap-1.5 text-sm {status === 'saved' ? 'text-ok' : status === 'pending' || status === 'saving' ? 'text-muted' : 'text-danger'}" role="status" aria-live="polite">
			{#if leaveInProgress || uploading > 0 || status === 'saving' || status === 'pending'}
				<CircleNotchIcon size={16} class="animate-spin" />
			{:else if status === 'saved'}
				<CheckCircleIcon size={16} />
			{:else}
				<WarningCircleIcon size={16} />
			{/if}
			<span class="max-sm:sr-only">
				{leaveInProgress ? 'Finishing before you leave…' : uploading > 0 ? `Uploading ${uploading}…` : statusText[status]}
			</span>
		</span>
		{#if status === 'conflict'}
			<Button size="sm" icon={ArrowClockwiseIcon} onclick={reloadLatest}>Reload</Button>
		{/if}
		<Button href="/dashboard/{data.id}" size="sm" variant="primary" icon={CheckIcon}>Done</Button>
	</div>
</div>

{#if status === 'failed'}
	<div class="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-danger/40 bg-danger/5 p-4 text-sm" role="alert">
		<span class="flex items-center gap-2 text-danger"><WarningCircleIcon size={18} /> {failure}</span>
		{#if !finalFailure}<Button size="sm" icon={ArrowClockwiseIcon} onclick={retryNow}>Try again</Button>{/if}
	</div>
{/if}
{#if status === 'conflict'}
	<div class="mb-4 flex gap-2 rounded-2xl border border-danger/40 bg-danger/5 p-4 text-sm" role="alert">
		<WarningCircleIcon size={18} class="shrink-0 text-danger" />
		<span>This invitation was changed in another tab or device after you opened it. Copy anything you want to keep from this tab, then choose <strong>Reload</strong>.</span>
	</div>
{/if}
{#if issues.length}
	<div class="mb-4 rounded-2xl border border-danger/40 bg-danger/5 p-4 text-sm" role="alert">
		<p class="flex items-center gap-2 font-medium text-danger"><WarningCircleIcon size={18} /> Fix these to save your changes</p>
		<ul class="mt-2 list-disc pl-6">
			{#each issues as issue, i (i)}
				<li>{issue.path.length ? `${issueLabel(issue.path, hostsLabel)}: ` : ''}{issue.message}</li>
			{/each}
		</ul>
	</div>
{/if}

<div class="mb-4 flex flex-wrap items-center justify-between gap-3">
	<!-- Phones: switch between the form and the preview -->
	<div class="inline-flex rounded-full border border-line bg-card p-1 lg:hidden" role="group" aria-label="Editor view">
		<Button size="sm" variant={mobileTab === 'edit' ? 'primary' : 'ghost'} class="px-3.5! {mobileTab === 'edit' ? '' : unselectedClass}" aria-pressed={mobileTab === 'edit'} onclick={() => (mobileTab = 'edit')}><PencilSimpleIcon size={16} /> Edit</Button>
		<Button size="sm" variant={mobileTab === 'preview' ? 'primary' : 'ghost'} class="px-3.5! {mobileTab === 'preview' ? '' : unselectedClass}" aria-pressed={mobileTab === 'preview'} onclick={() => (mobileTab = 'preview')}><DeviceMobileIcon size={16} /> Preview</Button>
	</div>
	{#if langs.length > 1}
		<div class="flex min-w-0 flex-wrap items-center gap-1 rounded-2xl border border-line bg-card p-1 {mobileTab === 'preview' ? 'max-lg:hidden' : ''}" role="group" aria-label="Language you are editing">
			<TranslateIcon size={16} class="mx-1.5 text-muted" />
			{#each langs as l (l)}
				<Button size="sm" variant={editLang === l ? 'primary' : 'ghost'} class={editLang === l ? '' : unselectedClass} aria-pressed={editLang === l} onclick={() => (editLang = l)} lang={l}>{LANGUAGES[l].native}</Button>
			{/each}
		</div>
	{/if}
</div>

<div class="grid gap-6 lg:grid-cols-[minmax(0,1fr)_400px]">
	<div class="grid content-start gap-3 {mobileTab === 'preview' ? 'max-lg:hidden' : ''}">
		<Section title={hostsLabel} description="Names, parents and portraits" icon={HeartIcon} open>
			<label class="grid gap-1.5">
				<span class="ed-label">Invitation title <span class="font-normal text-muted">(for your dashboard)</span></span>
				<Input bind:value={title} maxlength={120} required />
			</label>
			<div class="grid gap-1.5 sm:max-w-xs">
				<label for="ed-occasion" class="ed-label">Occasion</label>
				<Select id="ed-occasion" bind:value={content.occasion}>
					{#each OCCASIONS as occasion (occasion)}
						<option value={occasion}>{OCCASION_LABELS[occasion]}</option>
					{/each}
				</Select>
			</div>
			<label class="grid gap-1.5 sm:max-w-xs">
				<span class="ed-label">Region</span>
				<Select bind:value={content.region}>
					<option value="IN">India</option>
					<option value="US">United States</option>
				</Select>
			</label>
			<div class="grid gap-4 md:grid-cols-2">
				<fieldset class="grid content-start gap-4 rounded-xl border border-line p-4">
					<legend class="flex items-center gap-1.5 px-1 text-sm font-medium text-muted"><UserIcon size={16} /> {firstLabel}</legend>
					<LText bind:value={content.hosts.partner1.name} lang={editLang} defaultLang={def} label="Name" required placeholder="Alex" />
					<LText bind:value={content.hosts.partner1.fullName} lang={editLang} defaultLang={def} label="Full name" placeholder="As it should appear on the invitation" />
					<LText bind:value={content.hosts.partner1.parents} lang={editLang} defaultLang={def} label="Parents" placeholder="Names of the parents" />
					<LText bind:value={content.hosts.partner1.bio} lang={editLang} defaultLang={def} label="A few words" multiline />
					<PhotoField bind:value={content.hosts.partner1.photo} invitationId={data.id} tracker={uploads} label="Portrait of {couple ? '' : 'the '}{inSentence(firstLabel)}" />
				</fieldset>
				{#if content.hosts.partner2}
					<fieldset class="grid content-start gap-4 rounded-xl border border-line p-4">
						<legend class="flex items-center gap-1.5 px-1 text-sm font-medium text-muted"><UserIcon size={16} /> {secondLabel}</legend>
						<LText bind:value={content.hosts.partner2.name} lang={editLang} defaultLang={def} id="ed-partner2-name" label="Name" required placeholder="Sam" />
						<LText bind:value={content.hosts.partner2.fullName} lang={editLang} defaultLang={def} label="Full name" />
						<LText bind:value={content.hosts.partner2.parents} lang={editLang} defaultLang={def} label="Parents" />
						<LText bind:value={content.hosts.partner2.bio} lang={editLang} defaultLang={def} label="A few words" multiline />
						<PhotoField bind:value={content.hosts.partner2.photo} invitationId={data.id} tracker={uploads} label="Portrait of {couple ? '' : 'the '}{inSentence(secondLabel)}" />
						<Button size="sm" variant="ghost" icon={UserMinusIcon} class="justify-self-start" onclick={() => (content.hosts.partner2 = undefined)}>Remove {inSentence(secondLabel)}</Button>
					</fieldset>
				{:else}
					<div class="grid place-items-center rounded-xl border border-dashed border-line p-6">
						<Button icon={UserPlusIcon} onclick={() => openEditorField(ensurePartner2, 'ed-partner2-name')}>Add {inSentence(secondLabel)}</Button>
					</div>
				{/if}
			</div>
			<label class="grid gap-1.5 sm:max-w-xs">
				<span class="ed-label">Monogram on the opening doors</span>
				<Input maxlength={12} placeholder="A & S" value={content.hosts.monogram ?? ''} oninput={(e) => (content.hosts.monogram = e.currentTarget.value.trim() || undefined)} />
				<span class="ed-hint">Leave empty to use the initials.</span>
			</label>
		</Section>

		<Section title="Photos and music" description="Cover, gallery and background music" icon={ImagesIcon} count={content.gallery.length + (content.cover ? 1 : 0)}>
			<PhotoField bind:value={content.cover} invitationId={data.id} tracker={uploads} label="Cover photo" hint="A tall photo works best." />

			<div class="grid gap-3 border-t border-line pt-5">
				<div class="flex items-baseline justify-between gap-2">
					<span class="ed-label">Gallery</span>
					<span class="ed-hint">{content.gallery.length} / 40 photos</span>
				</div>
				{#if content.gallery.length}
					<ul class="grid grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] gap-3">
						{#each content.gallery as g, i (g)}
							<li class="grid min-w-0 content-start gap-2 rounded-xl border border-line bg-paper p-2">
								<img src={g.src} alt="" class="aspect-square w-full rounded-lg object-cover" />
								<Input class="min-w-0 text-sm" placeholder="Description" aria-label="Gallery photo {i + 1} description" maxlength={300} value={g.alt ?? ''} oninput={(e) => (g.alt = e.currentTarget.value || undefined)} />
								<div class="flex items-center justify-between">
									<div class="flex">
										<IconButton icon={ArrowLeftIcon} size="sm" label="Move photo {i + 1} earlier" disabled={i === 0} onclick={() => move(content.gallery, i, -1)} />
										<IconButton icon={ArrowRightIcon} size="sm" label="Move photo {i + 1} later" disabled={i === content.gallery.length - 1} onclick={() => move(content.gallery, i, 1)} />
									</div>
									<IconButton icon={TrashIcon} size="sm" tone="danger" label="Remove photo {i + 1}" onclick={() => content.gallery.splice(i, 1)} />
								</div>
							</li>
						{/each}
					</ul>
				{/if}
				<FileInput
					id="ed-gallery-file"
					accept="image/*"
					multiple
					block
					class={addClass}
					label={galleryBusy > 0 ? `Uploading ${galleryBusy} photos to the gallery` : 'Add photos to the gallery'}
					disabled={galleryBusy > 0 || content.gallery.length >= 40}
					onchange={addGalleryPhotos}
				>
					{#if galleryBusy > 0}<CircleNotchIcon size={16} class="animate-spin" /> Uploading {galleryBusy}…{:else}<ImagesIcon size={16} /> Add photos{/if}
				</FileInput>
				{#if galleryErrors.length}
					<div class="text-sm text-danger" role="alert">
						<p>{galleryErrors.length === 1 ? 'One photo could not be added:' : `${galleryErrors.length} photos could not be added:`}</p>
						<ul class="list-disc pl-5">{#each galleryErrors as msg, i (i)}<li>{msg}</li>{/each}</ul>
					</div>
				{/if}
			</div>

			<div class="grid gap-3 border-t border-line pt-5">
				<span class="ed-label flex items-center gap-1.5" id="ed-music-label"><MusicNotesIcon size={16} /> Background music</span>
				{#if content.music}
					<audio controls preload="none" src={content.music.src} class="w-full max-w-md"></audio>
					<div class="grid gap-3 sm:grid-cols-2">
						<label class="grid gap-1.5"><span class="ed-label">Song title</span><Input maxlength={200} value={content.music.title ?? ''} oninput={(e) => content.music && (content.music.title = e.currentTarget.value || undefined)} /></label>
						<label class="grid gap-1.5"><span class="ed-label">Credit <span class="font-normal text-muted">(artist, licence)</span></span><Input maxlength={300} value={content.music.credit ?? ''} oninput={(e) => content.music && (content.music.credit = e.currentTarget.value || undefined)} /></label>
					</div>
				{/if}
				<div class="flex flex-wrap items-center gap-2">
					<FileInput accept="audio/mpeg,audio/mp3,audio/mp4,audio/x-m4a,.mp3,.m4a" size="sm" icon={musicBusy ? CircleNotchIcon : UploadSimpleIcon} label={musicBusy ? 'Uploading background music' : `${content.music ? 'Replace' : 'Upload'} background music`} disabled={musicBusy} onchange={uploadMusic}>
						{musicBusy ? 'Uploading…' : content.music ? 'Replace' : 'Upload music'}
					</FileInput>
					{#if content.music}<Button size="sm" variant="ghost" icon={TrashIcon} disabled={musicBusy} onclick={() => (content.music = undefined)}>Remove</Button>{/if}
				</div>
				<span class="ed-hint">MP3 or M4A, under 12 MB. Use music you have the rights to share.</span>
				{#if musicError}<p class="text-sm text-danger" role="alert">{musicError}</p>{/if}
			</div>
		</Section>

		<Section title="Welcome and families" description="Invocation, opening line and families" icon={HandsPrayingIcon}>
			<div class="grid gap-4 sm:grid-cols-[minmax(0,12rem)_1fr]">
				<div class="grid content-start gap-1.5">
					<label for="ed-invocation" class="ed-label">Invocation</label>
					<Select id="ed-invocation" bind:value={content.invocation.kind}>
						{#each INVOCATIONS as k (k)}<option value={k}>{invocationLabel[k]}</option>{/each}
					</Select>
				</div>
				{#if content.invocation.kind !== 'none'}
					<LText bind:value={content.invocation.text} lang={editLang} defaultLang={def} label="Invocation line" placeholder={invocationPlaceholder[content.invocation.kind]} />
				{/if}
			</div>
			<LText bind:value={content.gateLine} lang={editLang} defaultLang={def} label="Line on the opening doors" placeholder="Our families request the pleasure of your company" />
			<LText bind:value={content.welcome} lang={editLang} defaultLang={def} label="Welcome message" multiline />
			{#if !content.families}
				{@render addButton('Add a line about your families', false, () => (content.families = {}))}
			{:else}
				{#if blessingsShown}
					<LText bind:value={content.families.blessings} lang={editLang} defaultLang={def} id="ed-blessings" label="With the blessings of" placeholder="Names of grandparents or elders" multiline />
				{:else}
					{@render addButton('Add a blessings line', false, () => openEditorField(() => (blessingsShown = true), 'ed-blessings'))}
				{/if}
				<LText bind:value={content.families.invitedBy} lang={editLang} defaultLang={def} label="Invited by" placeholder="With love from our families" />
			{/if}
		</Section>

		<Section title="Events" description="Dates, times and venues" icon={CalendarDotsIcon} count={content.events.length} open>
			<label class="grid gap-1.5 sm:max-w-sm">
				<span class="ed-label flex items-center gap-1.5"><GlobeHemisphereEastIcon size={16} /> Time zone for all events</span>
				<Select bind:value={content.timezone}>
					{#each preferredZones as zone (zone)}<option value={zone}>{commonLabels.get(timeZoneKey(zone)) ?? zone}</option>{/each}
					{#if remainingCommonZones.length}
						<optgroup label="Common">
							{#each remainingCommonZones as [zone, label] (zone)}<option value={zone}>{label}</option>{/each}
						</optgroup>
					{/if}
					{#if remainingIanaZones.length}
						<optgroup label="All time zones">
							{#each remainingIanaZones as zone (zone)}<option value={zone}>{zone}</option>{/each}
						</optgroup>
					{/if}
				</Select>
			</label>
			{#each content.events as ev, i (ev.id)}
				<fieldset class="grid gap-4 rounded-xl border border-line bg-paper/40 p-4">
					<legend class="sr-only">Event {i + 1}</legend>
					<div class="flex items-center justify-between gap-2">
						<span class="text-sm font-medium text-muted">Event {i + 1}</span>
						{@render itemTools(content.events, i, 'event', content.events.length > 1)}
					</div>
					<div class="grid gap-4 sm:grid-cols-[1fr_minmax(0,11rem)]">
						<LText bind:value={ev.name} lang={editLang} defaultLang={def} label="Name" required placeholder="Welcome dinner" />
						<label class="grid gap-1.5">
							<span class="ed-label">Type</span>
							<Select bind:value={ev.kind}>
								{#each generalKinds as k (k)}<option value={k}>{kindLabel[k]}</option>{/each}
								<optgroup label="South Asian wedding events">
									{#each southAsianKinds as k (k)}<option value={k}>{kindLabel[k]}</option>{/each}
								</optgroup>
							</Select>
						</label>
					</div>
					<div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-[1.3fr_1fr_1fr]">
						<label class="grid gap-1.5 sm:col-span-2 xl:col-span-1"><span class="ed-label">Date</span><Input type="date" required bind:value={ev.date} /></label>
						<label class="grid gap-1.5"><span class="ed-label">Starts</span><Input type="time" required bind:value={ev.start} /></label>
						<label class="grid gap-1.5">
							<span class="ed-label">Ends <span class="font-normal text-muted">(optional)</span></span>
							<Input type="time" value={ev.end ?? ''} oninput={(e) => (ev.end = e.currentTarget.value || undefined)} />
						</label>
					</div>
					<label class="grid gap-1.5">
						<span class="ed-label flex items-center gap-1.5"><MapPinIcon size={16} /> Venue</span>
						<Select value={ev.venueId ?? ''} onchange={(e) => (ev.venueId = e.currentTarget.value || undefined)}>
							<option value="">No venue</option>
							{#each content.venues as v (v.id)}
								<option value={v.id}>{(v.name && typeof v.name === 'object' ? v.name[def] : v.name) || v.id}</option>
							{/each}
						</Select>
						{#if !content.venues.length}<span class="ed-hint">Add venues in the Venues section below.</span>{/if}
					</label>
					<LText bind:value={ev.description} lang={editLang} defaultLang={def} label="Description" multiline />
					<LText bind:value={ev.dressCode} lang={editLang} defaultLang={def} label="Dress code" />
					<label class="flex items-center gap-2 text-sm">
						<Radio name="main-event" checked={!!ev.main} onchange={() => setMain(i)} />
						<StarIcon size={16} class="text-accent" /> Main event <span class="text-muted">(the countdown counts to this one)</span>
					</label>
				</fieldset>
			{/each}
			{@render addButton('Add event', content.events.length >= 20, () => content.events.push(newEvent(content)))}
		</Section>

		<Section title="Venues" description="Where each event happens" icon={MapPinIcon} count={content.venues.length}>
			{#each content.venues as v, i (v.id)}
				<fieldset class="grid gap-4 rounded-xl border border-line bg-paper/40 p-4">
					<legend class="sr-only">Venue {i + 1}</legend>
					<div class="flex items-center justify-between gap-2">
						<span class="text-sm font-medium text-muted">Venue {i + 1}</span>
						<IconButton icon={TrashIcon} size="sm" tone="danger" label="Remove venue {i + 1}" onclick={() => removeVenue(content, v.id)} />
					</div>
					<LText bind:value={v.name} lang={editLang} defaultLang={def} label="Name" required placeholder="The Garden Hall" />
					<LText
						bind:value={v.address}
						lang={editLang}
						defaultLang={def}
						label="Address"
						required
						placeholder={content.region === 'US' ? '123 Main St, Austin, TX 78701' : '12 Garden Road, Riverside'}
					/>
					<LText bind:value={v.city} lang={editLang} defaultLang={def} label="City" placeholder={content.region === 'US' ? 'Austin' : 'Riverside'} />
					<label class="grid gap-1.5">
						<span class="ed-label">Map link (optional)</span>
						<Input type="url" inputmode="url" placeholder="https://maps.app.goo.gl/…" value={v.mapsUrl ?? ''} oninput={(e) => (v.mapsUrl = e.currentTarget.value.trim() || undefined)} />
					</label>
					<LText bind:value={v.notes} lang={editLang} defaultLang={def} label="Notes" placeholder="Parking at the venue" />
				</fieldset>
			{/each}
			{@render addButton('Add venue', content.venues.length >= 20, () => content.venues.push(newVenue(content)))}
		</Section>

		<Section title="Your story" description="Short chapters guests can swipe through" icon={BookOpenTextIcon} count={content.story.length}>
			{#each content.story as chapter, i (i)}
				<fieldset class="grid gap-4 rounded-xl border border-line bg-paper/40 p-4">
					<legend class="sr-only">Chapter {i + 1}</legend>
					<div class="flex items-center justify-between gap-2">
						<span class="text-sm font-medium text-muted">Chapter {i + 1}</span>
						{@render itemTools(content.story, i, 'chapter')}
					</div>
					<div class="grid gap-4 sm:grid-cols-[minmax(0,12rem)_1fr]">
						<LText bind:value={chapter.when} lang={editLang} defaultLang={def} label="When" placeholder="Summer 2021" />
						<LText bind:value={chapter.title} lang={editLang} defaultLang={def} label="Title" required />
					</div>
					<LText bind:value={chapter.body} lang={editLang} defaultLang={def} label="Story" multiline />
				</fieldset>
			{/each}
			{@render addButton('Add chapter', content.story.length >= 12, () => content.story.push({ title: {} }))}
		</Section>

		<Section title="Closing and contacts" description="A last line and who to call" icon={PhoneIcon}>
			{#if !content.closing}
				{@render addButton('Add a closing message', false, () => (content.closing = {}))}
			{:else}
				<LText bind:value={content.closing.quote} lang={editLang} defaultLang={def} label="Closing line" multiline />
				<LText bind:value={content.closing.signoff} lang={editLang} defaultLang={def} label="Signed" placeholder="Alex & Sam" />
			{/if}
			<div class="grid gap-3 border-t border-line pt-5">
				<span class="ed-label">People guests can call</span>
				{#each content.contacts as ct, i (i)}
					<div class="grid gap-2 rounded-xl border border-line bg-paper/40 p-3 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-center sm:border-0 sm:bg-transparent sm:p-0">
						<Input aria-label="Contact {i + 1} name" placeholder="Name" maxlength={100} bind:value={ct.name} />
						<Input aria-label="Contact {i + 1} role" placeholder="Alex's parent" maxlength={100} value={ct.role ?? ''} oninput={(e) => (ct.role = e.currentTarget.value || undefined)} />
						<Input aria-label="Contact {i + 1} phone" type="tel" placeholder={content.region === 'US' ? '+1 …' : '+91 …'} maxlength={30} bind:value={ct.phone} />
						<IconButton icon={TrashIcon} size="sm" tone="danger" label="Remove contact {i + 1}" class="justify-self-end" onclick={() => content.contacts.splice(i, 1)} />
					</div>
				{/each}
				{@render addButton('Add contact', content.contacts.length >= 6, () => content.contacts.push({ name: '', phone: '' }))}
			</div>
		</Section>

		<Section title="Languages" description="The languages guests can switch between" icon={TranslateIcon}>
			<p class="text-sm text-muted">Turn on each language you'll write the invitation in. Use the language switch at the top to type in each one.</p>
			<div class="grid grid-cols-2 gap-2 sm:grid-cols-3">
				{#each Object.entries(LANGUAGES) as [code, info] (code)}
					<label class="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm {langs.includes(code as Lang) ? 'border-accent/60 bg-accent/5' : 'border-line'}" lang={code}>
						<Checkbox checked={langs.includes(code as Lang)} disabled={code === def} onchange={(e) => toggleLang(code as Lang, e.currentTarget.checked)} />
						<span>{info.native}</span>
						{#if code !== 'en'}<span class="text-xs text-muted">{info.label}</span>{/if}
					</label>
				{/each}
			</div>
			<label class="grid gap-1.5 sm:max-w-xs">
				<span class="ed-label">Language guests see first</span>
				<Select bind:value={content.languages.default}>
					{#each langs as l (l)}<option value={l}>{LANGUAGES[l].native}</option>{/each}
				</Select>
			</label>
		</Section>

		<Section title="RSVP settings" description="What guests are asked when they reply" icon={EnvelopeSimpleOpenIcon}>
			<p class="text-sm text-muted">Publish with RSVPs turned on so guests can reply on the invitation and choose which events they’ll attend. If you set a deadline, replies close after that date.</p>
			<label class="flex items-center gap-2 text-sm"><Checkbox bind:checked={content.rsvp.enabled} /> Ask guests to RSVP</label>
			<div class="grid gap-4 sm:grid-cols-2">
				<label class="grid gap-1.5">
					<span class="ed-label">Reply by</span>
					<Input type="date" value={content.rsvp.deadline ?? ''} oninput={(e) => (content.rsvp.deadline = e.currentTarget.value || undefined)} />
				</label>
				<label class="grid gap-1.5">
					<span class="ed-label">Most extra guests per reply</span>
					<Input type="number" min="0" max="20" bind:value={content.rsvp.maxPlusOnes} disabled={!content.rsvp.allowPlusOnes} />
				</label>
			</div>
			<label class="flex items-center gap-2 text-sm"><Checkbox bind:checked={content.rsvp.allowPlusOnes} /> Guests can bring others</label>
			<label class="grid gap-1.5">
				<span class="ed-label">Meal choices <span class="font-normal text-muted">(comma separated)</span></span>
				<Input
					value={content.rsvp.mealOptions.join(', ')}
					onchange={(e) =>
						(content.rsvp.mealOptions = e.currentTarget.value
							.split(',')
							.map((s) => s.trim())
							.filter(Boolean)
							.slice(0, 10))}
				/>
			</label>
		</Section>

		<Section title="Design" description="Template, colours, fonts and animation" icon={PaletteIcon} open>
			<div class="grid gap-3 sm:grid-cols-2">
				{#each Object.values(TEMPLATES) as tpl (tpl.id)}
					<label class="flex gap-3 rounded-xl border p-3 transition {design.template === tpl.id ? 'border-accent bg-accent/5' : 'border-line'} {tpl.component ? 'cursor-pointer hover:border-accent/60' : 'opacity-50'}">
						<Radio name="template" class="mt-1" value={tpl.id} checked={design.template === tpl.id} onchange={() => chooseTemplate(tpl.id)} disabled={!tpl.component} />
						<span class="grid gap-0.5">
							<span class="font-serif text-lg">{tpl.name}</span>
							<span class="text-xs text-muted">{tpl.component ? tpl.tagline : 'Coming soon'}</span>
						</span>
					</label>
				{/each}
			</div>
			{#if TEMPLATES[design.template]?.palettes.length}
				<fieldset class="grid gap-2">
					<legend class="ed-label">Colours</legend>
					<div class="flex flex-wrap gap-2">
						{#each TEMPLATES[design.template].palettes as p (p.id)}
							{@const selected = paletteOf(design) === p.id}
							<label class="flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1.5 text-sm {selected ? 'border-accent bg-accent/5' : 'border-line hover:border-accent/60'}">
								<Radio name="palette" value={p.id} checked={selected} onchange={() => (design.palette = p.id)} />
								{p.label}
							</label>
						{/each}
					</div>
				</fieldset>
			{/if}
			<label class="flex items-start gap-2 text-sm">
				<Checkbox class="mt-0.5" checked={design.animations !== 'none'} onchange={(e) => (design.animations = e.currentTarget.checked ? 'full' : 'none')} />
				<span>Animations <span class="text-muted">(doors opening, gentle fades). Guests who turn off motion on their phone never see them.</span></span>
			</label>
			<ThemeFields bind:design />
		</Section>
	</div>

	<aside class="lg:sticky lg:top-20 lg:self-start {mobileTab === 'edit' ? 'max-lg:hidden' : ''}" aria-label="Live preview">
		<div class="mx-auto w-[min(100%,390px)] overflow-hidden rounded-[2.4rem] border-[10px] border-neutral-900 bg-black shadow-2xl ring-1 ring-line">
			<iframe bind:this={frame} title="Live preview" src="/preview/{data.id}?embed=1&gate=0" class="block h-[min(76vh,780px)] w-full"></iframe>
		</div>
		<p class="mt-3 flex items-center justify-center gap-1.5 text-xs text-muted">
			<DeviceMobileIcon size={14} /> Live preview ·
			<a href="/preview/{data.id}" target="_blank" rel="noopener" class="inline-flex items-center gap-1">open full screen <ArrowSquareOutIcon size={12} /></a>
		</p>
	</aside>
</div>
