import { eventEnd, eventStart } from './time';
import type { InvitationEvent } from './schema';

export interface CalendarEntry {
	uid: string;
	title: string;
	description: string;
	location: string;
	start: Date;
	end: Date;
}

export function calendarEntry(
	e: InvitationEvent,
	tz: string,
	opts: { uidPrefix: string; title: string; description: string; location: string }
): CalendarEntry {
	return {
		uid: `${opts.uidPrefix}-${e.id}@deargather`,
		title: opts.title,
		description: opts.description,
		location: opts.location,
		start: eventStart(e, tz),
		end: eventEnd(e, tz)
	};
}

const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

export function googleCalendarUrl(c: CalendarEntry): string {
	const p = new URLSearchParams({
		action: 'TEMPLATE',
		text: c.title,
		dates: `${stamp(c.start)}/${stamp(c.end)}`,
		details: c.description,
		location: c.location
	});
	return `https://calendar.google.com/calendar/render?${p}`;
}

/** RFC 5545 text escaping. */
function esc(s: string): string {
	return s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

/** Fold lines longer than 75 octets (RFC 5545 §3.1). */
function fold(line: string): string {
	const bytes = new TextEncoder().encode(line);
	if (bytes.length <= 75) return line;
	const out: string[] = [];
	let cur = '';
	let curLen = 0;
	for (const ch of line) {
		const len = new TextEncoder().encode(ch).length;
		if (curLen + len > (out.length ? 74 : 75)) {
			out.push(cur);
			cur = '';
			curLen = 0;
		}
		cur += ch;
		curLen += len;
	}
	out.push(cur);
	return out.join('\r\n ');
}

export function icsFile(entries: CalendarEntry[], now = new Date()): string {
	const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//DearGather//Invitation//EN', 'CALSCALE:GREGORIAN'];
	for (const c of entries) {
		lines.push(
			'BEGIN:VEVENT',
			`UID:${c.uid}`,
			`DTSTAMP:${stamp(now)}`,
			`DTSTART:${stamp(c.start)}`,
			`DTEND:${stamp(c.end)}`,
			`SUMMARY:${esc(c.title)}`,
			`DESCRIPTION:${esc(c.description)}`,
			`LOCATION:${esc(c.location)}`,
			'END:VEVENT'
		);
	}
	lines.push('END:VCALENDAR');
	return lines.map(fold).join('\r\n') + '\r\n';
}
