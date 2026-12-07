// Rental activity for the admin hub's dials (src/pages/admin/index.astro).
// Each order contributes up to four *events*, each dated by its own
// timestamp: requested (createdAt), scheduled (acceptedAt), active
// (activatedAt) and returned (returnedAt). A period's dial shows how many of
// each event happened in it, so one order placed and accepted in the same
// week counts once as requested and once as scheduled. Rejected and
// cancelled orders still count for the events they reached.
//
// Periods are read on an Oslo wall clock: the week runs Monday to Sunday,
// the month is the calendar month.
import { gte, or } from 'drizzle-orm';
import { db } from '../db/client';
import { orders } from '../db/schema';
import { addDaysIso, dateToIsoInOslo, todayIsoInOslo } from './dates';

export const ACTIVITY_EVENTS = ['requested', 'scheduled', 'active', 'returned'] as const;
export type ActivityEvent = (typeof ACTIVITY_EVENTS)[number];
export type ActivityCounts = Record<ActivityEvent, number>;

export const ACTIVITY_EVENT_LABELS: Record<ActivityEvent, string> = {
	requested: 'Requested',
	scheduled: 'Scheduled',
	active: 'Active',
	returned: 'Returned',
};

export interface ActivityPeriod {
	/** "This week" / "This month" */
	name: string;
	/** Short label for the ring's centre: "Week 49" / "December" */
	shortLabel: string;
	/** Inclusive YYYY-MM-DD bounds. */
	from: string;
	to: string;
	counts: ActivityCounts;
	total: number;
}

export interface OrderEventTimes {
	createdAt: Date;
	acceptedAt: Date | null;
	activatedAt: Date | null;
	returnedAt: Date | null;
}

/** Monday..Sunday (inclusive) of the week containing `today`. */
export function weekRange(today: string): { from: string; to: string } {
	const weekday = new Date(`${today}T00:00:00Z`).getUTCDay(); // 0 = Sunday
	const from = addDaysIso(today, -((weekday + 6) % 7));
	return { from, to: addDaysIso(from, 6) };
}

/** First..last day (inclusive) of the month containing `today`. */
export function monthRange(today: string): { from: string; to: string } {
	const [year, month] = today.split('-').map(Number);
	const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
	const mm = String(month).padStart(2, '0');
	return { from: `${year}-${mm}-01`, to: `${year}-${mm}-${String(last).padStart(2, '0')}` };
}

/** ISO 8601 week number (weeks start Monday; week 1 holds the year's first Thursday). */
export function isoWeekNumber(date: string): number {
	const d = new Date(`${date}T00:00:00Z`);
	const thursday = new Date(d);
	thursday.setUTCDate(d.getUTCDate() + 3 - ((d.getUTCDay() + 6) % 7));
	const yearStart = new Date(Date.UTC(thursday.getUTCFullYear(), 0, 1));
	return Math.ceil(((thursday.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
}

const EVENT_COLUMN: Record<ActivityEvent, keyof OrderEventTimes> = {
	requested: 'createdAt',
	scheduled: 'acceptedAt',
	active: 'activatedAt',
	returned: 'returnedAt',
};

/** Counts each event whose Oslo date falls inside [from, to]. */
export function countActivity(rows: OrderEventTimes[], range: { from: string; to: string }): ActivityCounts {
	const counts: ActivityCounts = { requested: 0, scheduled: 0, active: 0, returned: 0 };
	for (const row of rows) {
		for (const event of ACTIVITY_EVENTS) {
			const at = row[EVENT_COLUMN[event]];
			if (!at) continue;
			const day = dateToIsoInOslo(at);
			if (day >= range.from && day <= range.to) counts[event] += 1;
		}
	}
	return counts;
}

function toPeriod(name: string, shortLabel: string, range: { from: string; to: string }, rows: OrderEventTimes[]): ActivityPeriod {
	const counts = countActivity(rows, range);
	const total = ACTIVITY_EVENTS.reduce((sum, event) => sum + counts[event], 0);
	return { name, shortLabel, ...range, counts, total };
}

export async function getRentalActivity(today: string = todayIsoInOslo()): Promise<{ week: ActivityPeriod; month: ActivityPeriod }> {
	const week = weekRange(today);
	const month = monthRange(today);
	// Only rows with an event on or after the earlier period start can count;
	// a day of slack covers the Oslo/UTC offset, the exact cut is countActivity's.
	const earliest = week.from < month.from ? week.from : month.from;
	const cutoff = new Date(`${addDaysIso(earliest, -1)}T00:00:00Z`);
	const rows = await db
		.select({
			createdAt: orders.createdAt,
			acceptedAt: orders.acceptedAt,
			activatedAt: orders.activatedAt,
			returnedAt: orders.returnedAt,
		})
		.from(orders)
		.where(
			or(
				gte(orders.createdAt, cutoff),
				gte(orders.acceptedAt, cutoff),
				gte(orders.activatedAt, cutoff),
				gte(orders.returnedAt, cutoff),
			),
		);

	const monthName = new Date(`${month.from}T00:00:00Z`).toLocaleDateString('en-GB', { month: 'long', timeZone: 'UTC' });
	return {
		week: toPeriod('This week', `Week ${isoWeekNumber(today)}`, week, rows),
		month: toPeriod('This month', monthName, month, rows),
	};
}
