import type { InvitationContent, InvitationEvent } from './schema';

export function isTimeZone(timeZone: string): boolean {
	try {
		new Intl.DateTimeFormat('en', { timeZone });
		return true;
	} catch {
		return false;
	}
}

/** Some browser configurations return an unknown zone that Intl cannot format. */
export function browserTimeZone(): string | undefined {
	const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
	return timeZone && isTimeZone(timeZone) ? timeZone : undefined;
}

/** Offset (ms) of `timeZone` from UTC at the given instant. */
function tzOffsetMs(instant: Date, timeZone: string): number {
	const parts = new Intl.DateTimeFormat('en-US', {
		timeZone,
		hourCycle: 'h23',
		year: 'numeric',
		month: '2-digit',
		day: '2-digit',
		hour: '2-digit',
		minute: '2-digit',
		second: '2-digit'
	}).formatToParts(instant);
	const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
	const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
	return asUtc - Math.floor(instant.getTime() / 1000) * 1000;
}

/** Convert a wall-clock date + time in `timeZone` to a UTC Date. */
export function zonedToUtc(date: string, time: string, timeZone: string): Date {
	const [y, m, d] = date.split('-').map(Number);
	const [hh, mm] = time.split(':').map(Number);
	const guess = Date.UTC(y, m - 1, d, hh, mm);
	// Two passes handle DST transitions; India has none but other celebrations might.
	let utc = guess - tzOffsetMs(new Date(guess), timeZone);
	utc = guess - tzOffsetMs(new Date(utc), timeZone);
	return new Date(utc);
}

/** Wall-clock "YYYY-MM-DD HH:MM" of an instant in `timeZone`. */
function wallTime(instant: number, timeZone: string): string {
	const parts = new Intl.DateTimeFormat('en-CA', {
		timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
	}).formatToParts(new Date(instant));
	const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
	return `${get('year')}-${get('month')}-${get('day')} ${get('hour')}:${get('minute')}`;
}

/**
 * Like zonedToUtc, but never earlier than the local time asked for: a repeated time resolves to its
 * second occurrence, and a time skipped by a DST change to just after the gap. For deadlines.
 */
export function zonedToUtcNotBefore(date: string, time: string, timeZone: string): Date {
	const [y, m, d] = date.split('-').map(Number);
	const [hh, mm] = time.split(':').map(Number);
	const guess = Date.UTC(y, m - 1, d, hh, mm);
	const day = 24 * 60 * 60 * 1000;
	const candidates = [
		guess - tzOffsetMs(new Date(guess - day), timeZone),
		guess - tzOffsetMs(new Date(guess + day), timeZone),
		zonedToUtc(date, time, timeZone).getTime()
	];
	const wanted = `${date} ${time.slice(0, 5)}`;
	const exact = candidates.filter((c) => wallTime(c, timeZone) === wanted);
	return new Date(Math.max(...(exact.length ? exact : candidates)));
}

export function addDays(isoDate: string, days: number): string {
	const [y, m, d] = isoDate.split('-').map(Number);
	return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** Calendar date (YYYY-MM-DD) of an instant in `timeZone`. */
export function dateIn(instant: Date, timeZone: string): string {
	return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(instant);
}

export function eventStart(e: InvitationEvent, tz: string): Date {
	return zonedToUtc(e.date, e.start, tz);
}

/** End time; defaults to start + 3h, and rolls past midnight when end < start. */
export function eventEnd(e: InvitationEvent, tz: string): Date {
	const start = eventStart(e, tz);
	if (!e.end) return new Date(start.getTime() + 3 * 3600_000);
	// An end time at or before the start means the event runs past midnight: move the
	// wall-clock date forward (not +24h of elapsed time) so DST changes stay correct.
	const endDate = e.end <= e.start ? addDays(e.date, 1) : e.date;
	return zonedToUtc(endDate, e.end, tz);
}

export function sortedEvents(c: InvitationContent): InvitationEvent[] {
	return [...c.events].sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));
}

/** The event the countdown targets: the one marked `main`, else the wedding, else the first. */
export function mainEvent(c: InvitationContent): InvitationEvent {
	const events = sortedEvents(c);
	return events.find((e) => e.main) ?? events.find((e) => e.kind === 'wedding') ?? events[0];
}

export function formatEventDate(e: InvitationEvent, tz: string, locale: string): string {
	return new Intl.DateTimeFormat(locale, {
		weekday: 'long',
		day: 'numeric',
		month: 'long',
		year: 'numeric',
		timeZone: tz
	}).format(eventStart(e, tz));
}

function clock(locale: string, timeZone: string): Intl.DateTimeFormat {
	return new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit', timeZone });
}

function timeRange(format: (instant: Date) => string, start: Date, end: Date | undefined): string {
	return end ? `${format(start)} – ${format(end)}` : format(start);
}

export function formatEventTime(e: InvitationEvent, tz: string, locale: string): string {
	return timeRange(clock(locale, tz).format, eventStart(e, tz), e.end ? eventEnd(e, tz) : undefined);
}

function shortZoneName(timeZone: string): (instant: Date) => string {
	// Use conventional Indian and US abbreviations even when the invitation uses another label language.
	const zoneLocale = ['asia/kolkata', 'asia/calcutta'].includes(timeZone.toLowerCase()) ? 'en-IN' : 'en-US';
	const names = new Intl.DateTimeFormat(zoneLocale, { timeZone, timeZoneName: 'short' });
	return (instant) => names.formatToParts(instant).find((part) => part.type === 'timeZoneName')?.value ?? timeZone;
}

function guestTimeRange(start: Date, end: Date | undefined, venueDate: string, guestZone: string, locale: string): string {
	const localStartDate = dateIn(start, guestZone);
	const spansDates = !!end && dateIn(end, guestZone) !== localStartDate;
	const changesOffset = !!end && tzOffsetMs(start, guestZone) !== tzOffsetMs(end, guestZone);
	const dateFormat = new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric', timeZone: guestZone });
	const timeFormat = clock(locale, guestZone);
	const zoneName = changesOffset ? shortZoneName(guestZone) : undefined;
	const label = (instant: Date) => {
		const time = timeFormat.format(instant);
		const zonedTime = zoneName ? `${time} ${zoneName(instant)}` : time;
		return spansDates ? `${dateFormat.format(instant)} · ${zonedTime}` : zonedTime;
	};
	const range = timeRange(label, start, end);
	return !spansDates && localStartDate !== venueDate ? `${dateFormat.format(start)} · ${range}` : range;
}

export function eventTimeLabels(
	event: InvitationEvent,
	venueZone: string,
	locale: string,
	guestZone?: string
): { venueTime: string; guestTime?: string } {
	const start = eventStart(event, venueZone);
	const end = event.end ? eventEnd(event, venueZone) : undefined;
	const venueClock = clock(locale, venueZone);
	const venueRange = timeRange(venueClock.format, start, end);
	if (!guestZone || guestZone === venueZone || tzOffsetMs(start, guestZone) === tzOffsetMs(start, venueZone)) {
		return { venueTime: venueRange };
	}

	const zoneAt = shortZoneName(venueZone);
	const startZone = zoneAt(start);
	const endZone = end ? zoneAt(end) : startZone;
	const venueTime = end && startZone !== endZone
		? `${venueClock.format(start)} ${startZone} – ${venueClock.format(end)} ${endZone}`
		: `${venueRange} ${startZone}`;
	return { venueTime, guestTime: guestTimeRange(start, end, event.date, guestZone, locale) };
}

export type EventPhase = 'before' | 'today' | 'after';

/** Before the start, during the event or the rest of its calendar day, or after. */
export function eventPhase(e: InvitationEvent, tz: string, now: Date): EventPhase {
	if (now < eventStart(e, tz)) return 'before';
	if (now < eventEnd(e, tz) || dateIn(now, tz) === e.date) return 'today';
	return 'after';
}

/** False when the wall-clock time does not exist in `timeZone` (skipped by a DST change). */
export function wallTimeExists(date: string, time: string, timeZone: string): boolean {
	const utc = zonedToUtc(date, time, timeZone);
	const f = new Intl.DateTimeFormat('en-CA', {
		timeZone,
		hourCycle: 'h23',
		year: 'numeric',
		month: '2-digit',
		day: '2-digit',
		hour: '2-digit',
		minute: '2-digit'
	}).formatToParts(utc);
	const get = (t: string) => f.find((p) => p.type === t)?.value;
	return `${get('year')}-${get('month')}-${get('day')}` === date && `${get('hour')}:${get('minute')}` === time;
}

export interface CountdownTarget {
	phase: EventPhase;
	/** The event the countdown section is about. */
	event: InvitationEvent;
}

/**
 * What the countdown shows: the main event until it starts; "today" while any event's day
 * is running; then the next event still to come; "after" only once the last event has ended.
 */
export function countdownTarget(c: InvitationContent, now: Date): CountdownTarget {
	const tz = c.timezone;
	const main = mainEvent(c);
	if (now < eventStart(main, tz)) return { phase: 'before', event: main };
	const events = sortedEvents(c);
	// Prefer a function in progress, then the main one if it is today, then the latest that started today.
	const today = events.filter((e) => eventPhase(e, tz, now) === 'today');
	const current =
		today.find((e) => now >= eventStart(e, tz) && now < eventEnd(e, tz)) ??
		today.find((e) => e === main) ??
		today.at(-1);
	if (current) return { phase: 'today', event: current };
	const next = events.find((e) => now < eventStart(e, tz));
	if (next) return { phase: 'before', event: next };
	return { phase: 'after', event: main };
}
