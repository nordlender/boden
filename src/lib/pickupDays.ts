import { and, asc, eq, gt, gte, or, type SQL } from 'drizzle-orm';
import { db } from '../db/client';
import { addDaysIso, formatDateShort, isIsoDate } from './dates';
import { pickupDays, pickupRecurringRules } from '../db/schema';
import { isPickupPending } from './orderStatus';
import type { PickupWindowDisplay } from './pickupWindowFormat';

const TIME_FORMAT = /^([01]\d|2[0-3]):[0-5]\d$/;

export function isValidDateString(value: string): boolean {
	return isIsoDate(value);
}

export function isValidTimeString(value: string): boolean {
	return TIME_FORMAT.test(value);
}

// Sunday-first, matching JS Date#getDay() — pickupRecurringRules.weekday and
// PickupDaysCalendar/RecurringPickupDayForm's <select> values both key off
// this same index.
export const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export type PickupDayKind = 'single' | 'recurring';

export interface PickupDayRow {
	id: number;
	date: string;
	startTime: string;
	endTime: string;
	where: string | null;
	userId: string;
	kind: PickupDayKind;
	recurringRuleId: number | null;
}

export interface PickupRecurringRuleRow {
	id: number;
	createdByUserId: string;
	weekday: number;
	startTime: string;
	endTime: string;
	startDate: string;
	endDate: string;
}

function groupWindowsByDate(rows: Array<PickupWindowDisplay & { date: string }>): Map<string, PickupWindowDisplay[]> {
	const byDate = new Map<string, PickupWindowDisplay[]>();
	const seen = new Set<string>();
	for (const { date, startTime, endTime, where } of rows) {
		// Two moderators (or overlapping recurring rules) can offer the exact
		// same window — members only need to see it once.
		const key = JSON.stringify([date, startTime, endTime, where]);
		if (seen.has(key)) continue;
		seen.add(key);
		byDate.set(date, [...(byDate.get(date) ?? []), { startTime, endTime, where }]);
	}
	return byDate;
}

async function selectWindows(where: SQL | undefined) {
	return db
		.select({ date: pickupDays.date, startTime: pickupDays.startTime, endTime: pickupDays.endTime, where: pickupDays.where })
		.from(pickupDays)
		.where(where)
		.orderBy(asc(pickupDays.date), asc(pickupDays.startTime), asc(pickupDays.endTime));
}

// Time + place of every pick-up window that hasn't ended yet, keyed by date.
// `now` is the Oslo wall clock (see nowInOslo): a window earlier today whose
// end time has passed is left out, so it neither lists nor colours today.
// The /reservation page colours the calendar from the keys (the only signal
// a member's calendar reads) and lists the selected day's windows under the
// calendar summary.
export async function getUpcomingPickupWindows(now: { date: string; time: string }): Promise<Record<string, PickupWindowDisplay[]>> {
	const rows = await selectWindows(
		or(gt(pickupDays.date, now.date), and(eq(pickupDays.date, now.date), gt(pickupDays.endTime, now.time))),
	);
	return Object.fromEntries(groupWindowsByDate(rows));
}

// Windows for one exact date, past or future — an order's pick-up day
// keeps showing its time/place on the order pages, and the
// /reservation/confirm overview lists the chosen day's windows.
export async function getPickupWindowsForDate(date: string): Promise<PickupWindowDisplay[]> {
	const rows = await selectWindows(eq(pickupDays.date, date));
	return groupWindowsByDate(rows).get(date) ?? [];
}

// The pick-up window(s) to show a member for their order (/orders/[code],
// /checkout/success), or undefined when the pick-up is no longer ahead (see
// isPickupPending) so the block is left out. For now every window on
// orders.fromDate; once #367/#343 add orders.pickupDayId, this returns just
// that confirmed row (falling back to the date's windows while unconfirmed),
// and a returnDayId counterpart joins it — callers and PickupInfo.astro stay
// unchanged.
export async function getOrderPickupWindows(order: { fromDate: string; status: string }): Promise<PickupWindowDisplay[] | undefined> {
	if (!isPickupPending(order.status)) return undefined;
	return getPickupWindowsForDate(order.fromDate);
}

// Full rows (both kinds, every submitter) for the moderator/admin pages'
// "All pickup days" table and for deriving "My"/"Other"/"Single" from —
// those are all filters over this same result set, not separate queries.
export async function listUpcomingPickupDays(fromDate: string): Promise<PickupDayRow[]> {
	return db
		.select()
		.from(pickupDays)
		.where(gte(pickupDays.date, fromDate))
		.orderBy(asc(pickupDays.date), asc(pickupDays.startTime));
}

// The hubs' Pickup days tile line: the next window that hasn't ended yet,
// from days sorted by date and start time (listUpcomingPickupDays). Past
// days and today's windows that already closed don't count, so the input
// may hold earlier dates. Shared by /admin and /moderator.
export function nextPickupLabel(days: Pick<PickupDayRow, 'date' | 'startTime' | 'endTime'>[], now: { date: string; time: string }): string {
	const next = days.find((day) => day.date > now.date || (day.date === now.date && day.endTime > now.time));
	if (!next) return 'None coming up';
	const weekday = new Date(`${next.date}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' });
	const when = next.date === now.date ? 'today' : `${weekday} ${formatDateShort(next.date)}`;
	return `Next: ${when}, ${next.startTime}–${next.endTime}`;
}

export interface NewSingleDay {
	date: string;
	startTime: string;
	endTime: string;
	where: string | null;
}

// Inserts one row per selected day from the calendar's hidden "Selected
// days" form. Malformed dates are dropped rather than throwing — the same
// "silently ignore, don't 500 the whole submission over one bad row"
// posture the old addAvailablePickupDate had. A moderator re-selecting a
// date they already offered hits pickup_days_single_user_date_unique and is
// silently ignored too (onConflictDoNothing), rather than erroring.
export async function createSingleDays(userId: string, days: NewSingleDay[]): Promise<void> {
	const valid = days.filter((day) => isValidDateString(day.date));
	if (valid.length === 0) return;
	await db
		.insert(pickupDays)
		.values(
			valid.map((day) => ({
				date: day.date,
				startTime: day.startTime,
				endTime: day.endTime,
				where: day.where,
				userId,
				kind: 'single' as const,
			})),
		)
		.onConflictDoNothing();
}

// Deletable only by the owning moderator, on a 'single' row — both checked
// in the WHERE clause itself, not just before calling, so there's no gap
// between "checked" and "deleted" to race or bypass. Returns whether a row
// actually matched and was removed, so the API route can 404 instead of
// silently no-opping on someone else's id.
export async function deleteSingleDay(id: number, userId: string): Promise<boolean> {
	const deleted = await db
		.delete(pickupDays)
		.where(and(eq(pickupDays.id, id), eq(pickupDays.userId, userId), eq(pickupDays.kind, 'single')))
		.returning({ id: pickupDays.id });
	return deleted.length > 0;
}

export async function listRecurringRules(): Promise<PickupRecurringRuleRow[]> {
	return db.select().from(pickupRecurringRules).orderBy(asc(pickupRecurringRules.startDate));
}

export interface NewRecurringRule {
	createdByUserId: string;
	weekday: number; // 0-6, see WEEKDAY_NAMES
	startTime: string;
	endTime: string;
	startDate: string;
	endDate: string;
}

// Every date in [startDate, endDate] (inclusive both ends) that falls on
// `weekday`. Walked in UTC (matching the "YYYY-MM-DD as a bare calendar
// date, not a moment in time" treatment the rest of this app gives
// date-only columns — see addDaysIso in dates.ts) so a
// server running in a non-UTC timezone can't shift a date across midnight.
function datesForWeekday(startDate: string, endDate: string, weekday: number): string[] {
	const dates: string[] = [];
	// YYYY-MM-DD strings compare correctly as plain strings.
	let cursor = startDate;
	while (cursor <= endDate && new Date(`${cursor}T00:00:00Z`).getUTCDay() !== weekday) {
		cursor = addDaysIso(cursor, 1);
	}
	while (cursor <= endDate) {
		dates.push(cursor);
		cursor = addDaysIso(cursor, 7);
	}
	return dates;
}

// Creates the rule row plus every individual date it covers, atomically —
// a rule with zero matching dates (a range shorter than a week that never
// touches `weekday`) still creates the rule row itself with no generated
// days, rather than being rejected outright.
export async function createRecurringRule(input: NewRecurringRule): Promise<PickupRecurringRuleRow> {
	const dates = datesForWeekday(input.startDate, input.endDate, input.weekday);
	return db.transaction((tx) => {
		const rule = tx
			.insert(pickupRecurringRules)
			.values({
				createdByUserId: input.createdByUserId,
				weekday: input.weekday,
				startTime: input.startTime,
				endTime: input.endTime,
				startDate: input.startDate,
				endDate: input.endDate,
			})
			.returning()
			.get();

		if (dates.length > 0) {
			tx.insert(pickupDays)
				.values(
					dates.map((date) => ({
						date,
						startTime: input.startTime,
						endTime: input.endTime,
						where: null,
						userId: input.createdByUserId,
						kind: 'recurring' as const,
						recurringRuleId: rule.id,
					})),
				)
				.run();
		}

		return rule;
	});
}

// Cascades to every generated pickup_days row via recurringRuleId's
// onDelete: 'cascade' (see schema.ts) — no separate cleanup needed here.
export async function deleteRecurringRule(id: number): Promise<boolean> {
	const deleted = await db.delete(pickupRecurringRules).where(eq(pickupRecurringRules.id, id)).returning({ id: pickupRecurringRules.id });
	return deleted.length > 0;
}
