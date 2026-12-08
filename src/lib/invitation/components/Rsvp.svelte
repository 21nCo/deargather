<script lang="ts" module>
	interface TurnstileApi {
		render(el: HTMLElement, options: Record<string, unknown>): string;
		reset(id?: string): void;
		remove(id?: string): void;
	}
	declare global {
		interface Window {
			turnstile?: TurnstileApi;
		}
	}

	let scriptLoading: Promise<TurnstileApi> | undefined;

	/** Turnstile's script, loaded once and only when a guest reaches the form. */
	function loadTurnstile(): Promise<TurnstileApi> {
		if (window.turnstile) return Promise.resolve(window.turnstile);
		scriptLoading ??= new Promise((resolve, reject) => {
			const s = document.createElement('script');
			s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
			s.async = true;
			s.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error('turnstile')));
			s.onerror = () => {
				scriptLoading = undefined;
				reject(new Error('turnstile'));
			};
			document.head.appendChild(s);
		});
		return scriptLoading;
	}
</script>

<script lang="ts">
	import { legalPublished } from '#lib/legal.ts';
	import { tx, UI, ui, locale, type UiKey } from '../i18n.ts';
	import { sortedEvents } from '../time.ts';
	import type { InvitationContent, Lang } from '../schema.ts';
	import { eventStart } from '../time.ts';
	import CheckCircleIcon from 'phosphor-svelte/lib/CheckCircleIcon';
	import MinusIcon from 'phosphor-svelte/lib/MinusIcon';
	import PlusIcon from 'phosphor-svelte/lib/PlusIcon';

	let {
		content: c,
		lang,
		slug,
		siteKey,
		preview = false,
		headingId,
		class: cls = ''
	}: {
		content: InvitationContent;
		lang: Lang;
		slug: string;
		siteKey?: string;
		/** Editor and draft previews: the form is shown but can't be sent. */
		preview?: boolean;
		/** The template's own heading (it wraps the form in its section); otherwise the form adds one. */
		headingId?: string;
		class?: string;
	} = $props();

	const uid = $props.id();
	const t = (v: Parameters<typeof tx>[0]) => tx(v, lang, c.languages.default);
	const u = (key: UiKey) => ui(key, lang, c.region);
	const loc = $derived(locale(lang, c.region));
	const events = $derived(sortedEvents(c));
	const max = $derived(c.rsvp.allowPlusOnes ? 1 + c.rsvp.maxPlusOnes : 1);
	const dayFmt = $derived(new Intl.DateTimeFormat(loc, { weekday: 'short', day: 'numeric', month: 'short', timeZone: c.timezone }));
	const deadline = $derived(
		c.rsvp.deadline
			? new Intl.DateTimeFormat(loc, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
					new Date(`${c.rsvp.deadline}T12:00:00Z`)
				)
			: ''
	);

	interface RsvpState {
		open: boolean;
		sample: boolean;
		own: null | { name: string; phone: string; events: Record<string, number>; meal: string | null; message: string | null; revision: string };
	}
	type Status = 'loading' | 'open' | 'closed' | 'sample' | 'error';
	let status = $state<Status>('loading');
	let name = $state('');
	let phone = $state('');
	/** Per function: undefined = not answered yet, 0 = not coming, n = people coming. */
	let counts = $state<Record<string, number | undefined>>({});
	let meal = $state('');
	let message = $state('');
	let revision = $state<string | null>(null);
	const hasReply = $derived(revision !== null);
	let sending = $state(false);
	let saved = $state(false);
	let errorKey = $state<Parameters<typeof ui>[0] | ''>('');
	const errorLang = $derived(errorKey && !Object.hasOwn(UI[errorKey], lang) ? 'en' : lang);

	/** This form's answer for a function (own keys only, so an id like `constructor` reads nothing inherited). */
	const answer = (id: string): number | undefined => (Object.hasOwn(counts, id) ? counts[id] : undefined);
	const anyComing = $derived(events.some((e) => (answer(e.id) ?? 0) > 0));

	let section = $state<HTMLElement>();
	let widgetEl = $state<HTMLElement>();
	let widgetId: string | undefined;
	let token = '';

	// The guest's own earlier reply (from this device), and whether replies are open.
	$effect(() => {
		if (preview) {
			status = 'open';
			return;
		}
		let cancelled = false;
		fetch(`/${slug}/rsvp`, { headers: { accept: 'application/json' } })
			.then((r) => (r.ok ? (r.json() as Promise<RsvpState>) : Promise.reject(r.status)))
			.then((d) => {
				if (cancelled) return;
				if (d.own) {
					name = d.own.name;
					phone = d.own.phone;
					// Fit the saved reply to the invitation as it is now: functions removed since are
					// dropped, party sizes over a lowered limit are capped, a removed meal is cleared.
					const saved = d.own.events;
					counts = Object.fromEntries(
						events.filter((ev) => Object.hasOwn(saved, ev.id) && typeof saved[ev.id] === 'number').map((ev) => [ev.id, Math.min(max, Math.max(0, saved[ev.id]))])
					);
					meal = d.own.meal && c.rsvp.mealOptions.includes(d.own.meal) ? d.own.meal : '';
					message = d.own.message ?? '';
				}
				revision = d.own?.revision ?? null;
				status = d.sample ? 'sample' : d.open ? 'open' : 'closed';
			})
			.catch(() => !cancelled && (status = 'error'));
		return () => {
			cancelled = true;
		};
	});

	// Load Turnstile only once the form is near the screen.
	$effect(() => {
		if (preview || status !== 'open' || !siteKey || !section || !widgetEl) return;
		const el = widgetEl;
		const key = siteKey;
		const io = new IntersectionObserver(
			(entries) => {
				if (!entries.some((e) => e.isIntersecting)) return;
				io.disconnect();
				loadTurnstile()
					.then((ts) => {
						widgetId = ts.render(el, {
							sitekey: key,
							appearance: 'interaction-only',
							language: lang,
							callback: (v: string) => (token = v),
							'expired-callback': () => (token = ''),
							'error-callback': () => (token = '')
						});
					})
					.catch(() => (errorKey = 'rsvpErrorCheck'));
			},
			{ rootMargin: '400px' }
		);
		io.observe(section);
		return () => {
			io.disconnect();
			if (widgetId) window.turnstile?.remove(widgetId);
			widgetId = undefined;
		};
	});

	function setCount(id: string, n: number) {
		// A new object rather than counts[id] = …: assigning a key such as `constructor` on the state
		// proxy wouldn't create an own property.
		counts = { ...counts, [id]: Math.max(0, Math.min(max, n)) };
		saved = false;
		if (errorKey === 'rsvpErrorAnswer' && events.every((ev) => answer(ev.id) !== undefined)) errorKey = '';
	}

	const ERRORS: Record<string, Parameters<typeof ui>[0]> = {
		name: 'rsvpErrorName',
		phone: 'rsvpErrorPhone',
		phone_region: 'rsvpErrorPhoneRegion',
		phone_country: 'rsvpErrorPhoneCountry',
		events: 'rsvpErrorAnswer',
		check: 'rsvpErrorCheck',
		rate_limited: 'rsvpErrorBusy',
		paused: 'rsvpErrorPaused',
		closed: 'rsvpClosed',
		taken: 'rsvpErrorTaken',
		changed: 'rsvpErrorChanged',
		full: 'rsvpErrorFull',
		meal: 'rsvpErrorMeal',
		sample: 'rsvpSample',
		unavailable: 'rsvpErrorUnavailable'
	};

	async function submit(e: SubmitEvent) {
		e.preventDefault();
		if (preview || sending) return;
		errorKey = '';
		saved = false;
		if (!name.trim()) return (errorKey = 'rsvpErrorName');
		if (events.some((ev) => answer(ev.id) === undefined)) return (errorKey = 'rsvpErrorAnswer');
		sending = true;
		try {
			const r = await fetch(`/${slug}/rsvp`, {
				method: 'POST',
				headers: { 'content-type': 'application/json', accept: 'application/json' },
				body: JSON.stringify({
					name,
					phone,
					region: c.region,
					revision,
					events: Object.fromEntries(events.map((ev) => [ev.id, answer(ev.id) ?? 0])),
					meal: anyComing && meal ? meal : undefined,
					message: message.trim() || undefined,
					turnstileToken: token
				})
			});
			const d = (await r.json().catch(() => ({}))) as { ok?: boolean; error?: string; own?: RsvpState['own'] };
			if (r.ok && d.ok) {
				saved = true;
				if (d.own) {
					phone = d.own.phone;
					revision = d.own.revision;
				}
			} else {
				if (d.error === 'closed') status = 'closed';
				if (d.error === 'sample') status = 'sample';
				errorKey = ERRORS[d.error ?? ''] ?? 'rsvpError';
			}
		} catch {
			errorKey = 'rsvpError';
		} finally {
			sending = false;
			// A token works once; get a fresh one for the next send.
			token = '';
			if (widgetId) window.turnstile?.reset(widgetId);
		}
	}

	const disabled = $derived(preview || status !== 'open');
</script>

{#if c.rsvp.enabled}
	<div bind:this={section} class="inv-rsvp {cls}" role={headingId ? undefined : 'region'} aria-labelledby={headingId ? undefined : `${uid}-h`}>
		{#if !headingId}<h2 id="{uid}-h" class="inv-rsvp-title">{u('rsvpTitle')}</h2>{/if}
		{#if deadline}<p class="inv-rsvp-sub">{u('rsvpBy')} {deadline}</p>{/if}

		{#if preview}
			<p class="inv-rsvp-note">{u('rsvpPreview')}</p>
		{:else if status === 'sample'}
			<p class="inv-rsvp-note">{u('rsvpSample')}</p>
		{:else if status === 'closed'}
			<p class="inv-rsvp-note" role="status">{u('rsvpClosed')}</p>
		{/if}

		{#if status !== 'closed'}
			<form class="inv-rsvp-form" onsubmit={submit} novalidate aria-busy={status === 'loading'}>
				<fieldset {disabled}>
					<div class="inv-rsvp-row">
						<label>
							<span>{u('rsvpName')}</span>
							<input bind:value={name} autocomplete="name" maxlength="100" required />
						</label>
						<label>
							<span>{u('rsvpPhone')}</span>
							<input
								bind:value={phone}
								type="tel"
								inputmode="tel"
								autocomplete="tel"
								placeholder={c.region === 'US' ? '+1 …' : undefined}
								maxlength="32"
								required
								aria-describedby="{uid}-phone-hint"
							/>
							<small id="{uid}-phone-hint">{u('rsvpPhoneHint')}</small>
						</label>
					</div>

					<ul class="inv-rsvp-events">
						{#each events as ev (ev.id)}
							{@const n = answer(ev.id)}
							<li>
								<fieldset>
									<legend>
										<span class="inv-rsvp-event">{t(ev.name)}</span>
										<span class="inv-rsvp-date">{dayFmt.format(eventStart(ev, c.timezone))}</span>
									</legend>
									<div class="inv-rsvp-choice">
										<label class:on={n !== undefined && n > 0}>
											<input type="radio" name="{uid}-{ev.id}" checked={n !== undefined && n > 0} onchange={() => setCount(ev.id, Math.max(1, n ?? 1))} />
											{u('rsvpComing')}
										</label>
										<label class:on={n === 0}>
											<input type="radio" name="{uid}-{ev.id}" checked={n === 0} onchange={() => setCount(ev.id, 0)} />
											{u('rsvpNotComing')}
										</label>
									</div>
									{#if n !== undefined && n > 0 && max > 1}
										<div class="inv-rsvp-count">
											<span id="{uid}-{ev.id}-n">{u('rsvpHowMany')}</span>
											<button type="button" aria-label={u('rsvpFewer')} onclick={() => setCount(ev.id, n - 1)} disabled={n <= 1}><MinusIcon size={16} /></button>
											<output aria-live="polite" aria-labelledby="{uid}-{ev.id}-n">{n}</output>
											<button type="button" aria-label={u('rsvpMore')} onclick={() => setCount(ev.id, n + 1)} disabled={n >= max}><PlusIcon size={16} /></button>
										</div>
									{/if}
								</fieldset>
							</li>
						{/each}
					</ul>

					{#if anyComing && c.rsvp.mealOptions.length}
						<label>
							<span>{u('rsvpMeal')}</span>
							<select bind:value={meal}>
								<option value="">{u('rsvpNoPreference')}</option>
								{#each c.rsvp.mealOptions as m (m)}<option value={m}>{m}</option>{/each}
							</select>
						</label>
					{/if}

					<label>
						<span>{u('rsvpMessage')}</span>
						<textarea bind:value={message} rows="3" maxlength="500"></textarea>
					</label>

					<div class="inv-rsvp-turnstile" bind:this={widgetEl}></div>

					{#if !disabled && legalPublished()}
						<p class="inv-rsvp-privacy" lang={lang in UI.rsvpPrivacy ? lang : 'en'}>
							{u('rsvpPrivacy')}
							<a href="/privacy" hreflang="en" target="_blank" rel="noopener">{u('rsvpPrivacyLink')}</a>
						</p>
					{/if}
					<button class="inv-rsvp-send" type="submit" disabled={disabled || sending}>
						{sending ? u('rsvpSending') : hasReply ? u('rsvpUpdate') : u('rsvpSend')}
					</button>
				</fieldset>
				{#if saved}<p class="inv-rsvp-ok" role="status"><CheckCircleIcon size={18} /> {u('rsvpThanks')}</p>{/if}
				{#if errorKey}<p class="inv-rsvp-err" role="alert" lang={errorLang}>{u(errorKey)}</p>{/if}
				{#if status === 'error'}<p class="inv-rsvp-err" role="alert">{u('rsvpError')}</p>{/if}
			</form>
		{/if}
	</div>
{/if}

<style>
	.inv-rsvp {
		max-width: 36rem;
		margin: 0 auto;
		color: var(--inv-ink);
		text-align: start;
	}
	.inv-rsvp-title {
		margin: 0;
		text-align: center;
		font: inherit;
		font-size: 1.9rem;
		line-height: 1.2;
		color: var(--inv-ink);
	}
	.inv-rsvp-sub,
	.inv-rsvp-note {
		margin: 0.4rem 0 0;
		text-align: center;
		color: var(--inv-muted);
	}
	.inv-rsvp-privacy {
		font-size: 0.85rem;
		color: var(--inv-muted);
	}
	.inv-rsvp-privacy a {
		text-decoration: underline;
		text-underline-offset: 0.2em;
	}
	.inv-rsvp-form {
		margin-top: 1.5rem;
	}
	.inv-rsvp-form > fieldset {
		display: grid;
		gap: 1rem;
		margin: 0;
		padding: 0;
		border: 0;
		min-width: 0;
	}
	.inv-rsvp-form > fieldset:disabled {
		opacity: 0.6;
	}
	.inv-rsvp-row {
		display: grid;
		gap: 1rem;
	}
	@media (min-width: 560px) {
		.inv-rsvp-row {
			grid-template-columns: 1fr 1fr;
		}
	}
	label > span {
		display: block;
		margin-bottom: 0.35rem;
		font-size: 0.85rem;
		color: var(--inv-muted);
	}
	small {
		display: block;
		margin-top: 0.3rem;
		font-size: 0.78rem;
		color: var(--inv-muted);
	}
	input:not([type='radio']),
	select,
	textarea {
		width: 100%;
		box-sizing: border-box;
		padding: 0.65rem 0.8rem;
		border: 1px solid var(--inv-line);
		border-radius: var(--inv-card-radius, 10px);
		background: var(--inv-chip-bg);
		color: var(--inv-ink);
		font: inherit;
		font-size: 1rem;
	}
	select option {
		background: var(--inv-menu-bg);
		color: var(--inv-ink);
	}
	input:focus-visible,
	select:focus-visible,
	textarea:focus-visible,
	button:focus-visible,
	.inv-rsvp-choice label:focus-within {
		outline: 2px solid var(--inv-accent);
		outline-offset: 2px;
	}
	.inv-rsvp-events {
		display: grid;
		gap: 0.75rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.inv-rsvp-events fieldset {
		margin: 0;
		padding: 0.9rem 1rem;
		border: 1px solid var(--inv-line);
		border-radius: var(--inv-card-radius, 12px);
		min-width: 0;
	}
	legend {
		display: contents;
	}
	.inv-rsvp-event {
		display: inline;
		font-weight: 600;
	}
	.inv-rsvp-date {
		display: inline;
		margin-inline-start: 0.5rem;
		font-size: 0.85rem;
		color: var(--inv-muted);
	}
	.inv-rsvp-choice {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		margin-top: 0.7rem;
	}
	.inv-rsvp-choice label {
		display: inline-flex;
		align-items: center;
		min-height: 2.5rem;
		padding: 0 1rem;
		border: 1px solid var(--inv-line);
		border-radius: var(--inv-button-radius, 999px);
		background: var(--inv-chip-bg);
		cursor: pointer;
	}
	.inv-rsvp-choice label:hover {
		background: var(--inv-hover, var(--inv-chip-bg));
	}
	.inv-rsvp-choice label.on {
		border-color: var(--inv-accent);
		background: var(--inv-accent);
		color: var(--inv-on-accent);
	}
	.inv-rsvp-choice input {
		position: absolute;
		opacity: 0;
		pointer-events: none;
	}
	.inv-rsvp-count {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		margin-top: 0.7rem;
		font-size: 0.9rem;
		color: var(--inv-muted);
	}
	.inv-rsvp-count button {
		display: inline-grid;
		place-items: center;
		width: 2.25rem;
		height: 2.25rem;
		border: 1px solid var(--inv-line);
		border-radius: var(--inv-button-radius, 999px);
		background: var(--inv-chip-bg);
		color: var(--inv-ink);
		cursor: pointer;
	}
	.inv-rsvp-count button:disabled {
		opacity: 0.4;
		cursor: default;
	}
	.inv-rsvp-count output {
		min-width: 1.5rem;
		text-align: center;
		font-size: 1.1rem;
		color: var(--inv-ink);
	}
	.inv-rsvp-turnstile:empty {
		display: none;
	}
	.inv-rsvp-send {
		justify-self: center;
		min-height: 3rem;
		padding: 0 2rem;
		border: 0;
		border-radius: var(--inv-button-radius, 999px);
		background: var(--inv-accent);
		color: var(--inv-on-accent);
		font: inherit;
		font-size: 1rem;
		letter-spacing: 0.04em;
		cursor: pointer;
	}
	.inv-rsvp-send:disabled {
		opacity: 0.55;
		cursor: default;
	}
	.inv-rsvp-ok,
	.inv-rsvp-err {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 0.4rem;
		margin: 1rem 0 0;
		text-align: center;
	}
	.inv-rsvp-ok {
		color: var(--inv-accent);
	}
	.inv-rsvp-err {
		color: var(--inv-error, #b42318);
	}
</style>
