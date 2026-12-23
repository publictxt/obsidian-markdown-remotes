// Dates as the plugin writes and shows them. Pure.

/** ISO 8601 in local time with its offset, to the second: `2026-11-10T13:42:05+02:00`. */
export function localIso(d: Date, offsetMinutes = -d.getTimezoneOffset()): string {
	const local = new Date(d.getTime() + offsetMinutes * 60_000).toISOString().slice(0, 19);
	const sign = offsetMinutes < 0 ? '-' : '+';
	const abs = Math.abs(offsetMinutes);
	const pad = (n: number) => String(n).padStart(2, '0');
	return `${local}${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
}

const AGO: readonly [Intl.RelativeTimeFormatUnit, number][] = [['year', 365 * 86_400], ['month', 30 * 86_400], ['week', 7 * 86_400], ['day', 86_400], ['hour', 3600], ['minute', 60]];

/** How long before `now` the ISO datetime `iso` was: "3 days ago", or "just now" under a minute. */
export function ago(iso: string, now: Date): string {
	const seconds = (now.getTime() - Date.parse(iso)) / 1000;
	for (const [unit, size] of AGO) {
		if (seconds >= size) return new Intl.RelativeTimeFormat('en').format(-Math.floor(seconds / size), unit);
	}
	return 'just now';
}
