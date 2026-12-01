import type { InvitationContent } from './schema';
import { locale, tx } from './i18n';
import { dateIn, eventEnd, eventStart, formatEventTime, mainEvent, sortedEvents } from './time';

/** What the host's dashboard shows about an invitation's dates. */
export interface Glance {
	/** The main function's date (YYYY-MM-DD) and its label, e.g. "13 Feb 2027". */
	date: string;
	dateLabel: string;
	/** Calendar days from today (in the invitation's time zone) to the main function; negative once past. */
	daysLeft: number;
	countdown: string;
	/** `now`: under way; `next`: the first one not yet over (which may be under way). */
	events: { id: string; name: string; dateLabel: string; timeLabel: string; past: boolean; now: boolean; next: boolean }[];
}

/** Whole days between two YYYY-MM-DD dates. */
function dayDiff(from: string, to: string): number {
	const day = (d: string) => {
		const [y, m, dd] = d.split('-').map(Number);
		return Date.UTC(y, m - 1, dd) / 86_400_000;
	};
	return day(to) - day(from);
}

export function countdownLabel(daysLeft: number): string {
	if (daysLeft === 0) return 'Today';
	if (daysLeft === 1) return 'Tomorrow';
	if (daysLeft === -1) return 'Yesterday';
	return daysLeft > 0 ? `In ${daysLeft} days` : `${-daysLeft} days ago`;
}

export function glance(c: InvitationContent, now = new Date(), loc = locale('en', c.region)): Glance | null {
	const main = mainEvent(c);
	if (!main) return null;
	const tz = c.timezone;
	const def = c.languages.default;
	const short = new Intl.DateTimeFormat(loc, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: tz });
	const day = new Intl.DateTimeFormat(loc, { day: 'numeric', month: 'short', year: 'numeric', timeZone: tz });
	const daysLeft = dayDiff(dateIn(now, tz), main.date);
	const events = sortedEvents(c).map((e) => ({
		id: e.id,
		name: tx(e.name, def),
		dateLabel: short.format(eventStart(e, tz)),
		timeLabel: formatEventTime(e, tz, loc),
		past: eventEnd(e, tz).getTime() <= now.getTime(),
		now: eventStart(e, tz).getTime() <= now.getTime() && now.getTime() < eventEnd(e, tz).getTime(),
		next: false
	}));
	const next = events.find((e) => !e.past);
	if (next) next.next = true;
	return { date: main.date, dateLabel: day.format(eventStart(main, tz)), daysLeft, countdown: countdownLabel(daysLeft), events };
}
