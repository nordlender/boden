// Pure (no db import) grouping and labels for PickupAgenda.astro: upcoming
// pick-up windows grouped into ISO weeks (Monday first), then by date.
// Dates are bare YYYY-MM-DD strings, read on the UTC calendar like the
// helpers in dates.ts, so no timezone can shift a day.

export interface AgendaDay<Row> {
	date: string;
	rows: Row[];
}

export interface AgendaWeek<Row> {
	/** ISO week number, 1-53. */
	week: number;
	/** Monday and Sunday of the week, YYYY-MM-DD. */
	start: string;
	end: string;
	days: AgendaDay<Row>[];
}

const DAY_MS = 24 * 60 * 60 * 1000;

function toUtc(date: string): Date {
	return new Date(`${date}T00:00:00Z`);
}

function toIso(date: Date): string {
	return date.toISOString().slice(0, 10);
}

/** Monday of `date`'s ISO week. */
export function weekStartIso(date: string): string {
	const day = toUtc(date);
	const offset = (day.getUTCDay() + 6) % 7; // Monday = 0
	return toIso(new Date(day.getTime() - offset * DAY_MS));
}

/** ISO 8601 week number: the week holding the year's first Thursday is week 1. */
export function isoWeekNumber(date: string): number {
	const day = toUtc(date);
	const thursday = new Date(day.getTime() + (3 - ((day.getUTCDay() + 6) % 7)) * DAY_MS);
	const yearStart = Date.UTC(thursday.getUTCFullYear(), 0, 1);
	return Math.floor((thursday.getTime() - yearStart) / DAY_MS / 7) + 1;
}

/** Groups rows (already sorted by date, then time) into weeks and days, keeping their order. */
export function groupByWeek<Row extends { date: string }>(rows: Row[]): AgendaWeek<Row>[] {
	const weeks: AgendaWeek<Row>[] = [];
	for (const row of rows) {
		const start = weekStartIso(row.date);
		let week = weeks.at(-1);
		if (!week || week.start !== start) {
			week = { week: isoWeekNumber(row.date), start, end: toIso(new Date(toUtc(start).getTime() + 6 * DAY_MS)), days: [] };
			weeks.push(week);
		}
		let day = week.days.at(-1);
		if (!day || day.date !== row.date) {
			day = { date: row.date, rows: [] };
			week.days.push(day);
		}
		day.rows.push(row);
	}
	return weeks;
}

const MONTH = new Intl.DateTimeFormat('en-GB', { month: 'short', timeZone: 'UTC' });
const WEEKDAY_SHORT = new Intl.DateTimeFormat('en-GB', { weekday: 'short', timeZone: 'UTC' });

/** "7 – 13 Dec", or "29 Dec – 4 Jan" across a month boundary. */
export function formatWeekRange(start: string, end: string): string {
	const from = toUtc(start);
	const to = toUtc(end);
	const sameMonth = from.getUTCMonth() === to.getUTCMonth();
	return sameMonth
		? `${from.getUTCDate()} – ${to.getUTCDate()} ${MONTH.format(to)}`
		: `${from.getUTCDate()} ${MONTH.format(from)} – ${to.getUTCDate()} ${MONTH.format(to)}`;
}

/** "Mon", "Tue", ... */
export function formatWeekdayShort(date: string): string {
	return WEEKDAY_SHORT.format(toUtc(date));
}

/** "7 Dec" */
export function formatDayMonth(date: string): string {
	const day = toUtc(date);
	return `${day.getUTCDate()} ${MONTH.format(day)}`;
}
