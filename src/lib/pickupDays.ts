import { and, asc, eq, gt, gte, inArray, or, type SQL } from 'drizzle-orm';
import { db, type Tx } from '../db/client';
import { addDaysIso, isIsoDate, todayIsoInOslo } from './dates';
import { orders, pickupDays, pickupRecurringRules } from '../db/schema';
import type { QueryExecutor } from './availability';
import { PICKUP_WINDOW_HOLDING_STATUSES, RESERVING_STATUSES, RETURN_WINDOW_HOLDING_STATUSES, isPickupPending } from './orderStatus';
import type { PickupWindowDisplay } from './pickupWindowFormat';
import { isValidTimeString, windowOffersSlot } from './timeSlots';

// Lives in timeSlots.ts (db-free) now; re-exported for existing callers.
export { isValidTimeString };

export function isValidDateString(value: string): boolean {
	return isIsoDate(value);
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

// Ordered like getWindowsOnDate (start time, then id), so the first window
// offering a slot here — what the picker and the confirm page show the
// member — is the one findWindowForSlot (and so acceptOrder) assigns.
async function selectWindows(where: SQL | undefined) {
	return db
		.select({ date: pickupDays.date, startTime: pickupDays.startTime, endTime: pickupDays.endTime, where: pickupDays.where })
		.from(pickupDays)
		.where(where)
		.orderBy(asc(pickupDays.date), asc(pickupDays.startTime), asc(pickupDays.id));
}

// Time + place of every pick-up window that hasn't ended yet, keyed by date.
// `now` is the Oslo wall clock (see timeNowOslo): a window earlier today whose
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

export interface OrderTimeLeg {
	date: string;
	time: string;
	where: string | null;
}

type WindowPlace = { where: string | null } | null | undefined;

// The member's pick-up and return times to show on their order
// (/orders/[code], /checkout/success): pick-up while it's still ahead (see
// isPickupPending), return until the gear is back (RESERVING_STATUSES).
// Null for a leg that's done or never happens (rejected, cancelled). The
// place is that of the confirmed window (pickupDay / returnDay) once a
// moderator accepted, and before that of the window offering the time.
export function getOrderTimes(order: {
	status: string;
	fromDate: string;
	toDate: string;
	pickupTime: string;
	returnTime: string;
	pickupDay?: WindowPlace;
	returnDay?: WindowPlace;
}): { pickup: OrderTimeLeg | null; return: OrderTimeLeg | null } {
	const leg = (date: string, time: string, confirmed: WindowPlace): OrderTimeLeg => ({
		date,
		time,
		where: confirmed ? confirmed.where : (findWindowForSlot(date, time)?.where ?? null),
	});
	return {
		pickup: isPickupPending(order.status) ? leg(order.fromDate, order.pickupTime, order.pickupDay) : null,
		return: (RESERVING_STATUSES as readonly string[]).includes(order.status) ? leg(order.toDate, order.returnTime, order.returnDay) : null,
	};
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

// Every pick-up window on `date`, earliest first (then lowest id).
// Synchronous with an optional executor so order creation, reschedule and
// acceptOrder can check a member's time slots inside their transaction.
export function getWindowsOnDate(date: string, executor: QueryExecutor = db): PickupDayRow[] {
	return executor.select().from(pickupDays).where(eq(pickupDays.date, date)).orderBy(asc(pickupDays.startTime), asc(pickupDays.id)).all();
}

// The pick-up window on `date` that offers the `time` slot (see
// src/lib/timeSlots.ts), or undefined. When windows overlap, the
// earliest-starting one (then lowest id) wins, so the choice is stable.
// acceptOrder assigns it as the order's pickupDayId / returnDayId.
export function findWindowForSlot(date: string, time: string, executor: QueryExecutor = db): PickupDayRow | undefined {
	return getWindowsOnDate(date, executor).find((window) => windowOffersSlot(window, time));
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

export type DeletePickupDayResult =
	| { ok: true }
	| { ok: false; error: 'not_found' }
	// The window is the confirmed pick-up or return time of these scheduled
	// orders (orders.pickupDayId / returnDayId) — see assignedOrderCodes.
	| { ok: false; error: 'assigned'; orderCodes: string[] };

// Order codes of the orders that still need one of `dayIds` as their
// confirmed window: a scheduled order's pick-up or return window, or an
// active (picked-up) order's return window — see PICKUP/
// RETURN_WINDOW_HOLDING_STATUSES. Deleting such a window would silently drop
// the time a moderator confirmed to the member, so the deletes below refuse
// (#369; #370 will replace the block with alerting the members). Only
// windows dated today (Oslo) or later count: a past window is no time the
// member still has to come, so an order left 'scheduled' after a no-show
// doesn't block deleting it (or its whole recurring rule) forever.
export function assignedOrderCodes(dayIds: number[], executor: QueryExecutor = db, today: string = todayIsoInOslo()): string[] {
	if (dayIds.length === 0) return [];
	const upcoming = executor
		.select({ id: pickupDays.id })
		.from(pickupDays)
		.where(and(inArray(pickupDays.id, dayIds), gte(pickupDays.date, today)))
		.all()
		.map((row) => row.id);
	if (upcoming.length === 0) return [];
	const rows = executor
		.select({ orderCode: orders.orderCode })
		.from(orders)
		.where(
			or(
				and(inArray(orders.status, PICKUP_WINDOW_HOLDING_STATUSES), inArray(orders.pickupDayId, upcoming)),
				and(inArray(orders.status, RETURN_WINDOW_HOLDING_STATUSES), inArray(orders.returnDayId, upcoming)),
			),
		)
		.orderBy(asc(orders.orderCode))
		.all();
	return rows.map((row) => row.orderCode);
}

// The orders.pickupDayId / returnDayId FKs have no onDelete (a raw delete of
// an assigned window fails). Called only once assignedOrderCodes found no
// blocking order, so every remaining reference is from an order past needing
// it (done, or a window in the past) and is cleared here, in the same
// transaction as the delete.
function releaseNonBlockingReferences(tx: Tx, dayIds: number[]): void {
	if (dayIds.length === 0) return;
	tx.update(orders).set({ pickupDayId: null }).where(inArray(orders.pickupDayId, dayIds)).run();
	tx.update(orders).set({ returnDayId: null }).where(inArray(orders.returnDayId, dayIds)).run();
}

// Deletable only by the owning moderator, on a 'single' row — both checked
// in the WHERE clause itself, not just before calling, so there's no gap
// between "checked" and "deleted" to race or bypass. 'not_found' covers
// someone else's id too, so the API route can 404 instead of silently
// no-opping. Refuses with 'assigned' while an order still needs the window
// as its confirmed time, checked in the same transaction as the delete.
export async function deleteSingleDay(id: number, userId: string): Promise<DeletePickupDayResult> {
	return db.transaction((tx): DeletePickupDayResult => {
		const ownRow = and(eq(pickupDays.id, id), eq(pickupDays.userId, userId), eq(pickupDays.kind, 'single'));
		const row = tx.select({ id: pickupDays.id }).from(pickupDays).where(ownRow).get();
		if (!row) return { ok: false, error: 'not_found' };
		const orderCodes = assignedOrderCodes([row.id], tx);
		if (orderCodes.length > 0) return { ok: false, error: 'assigned', orderCodes };
		releaseNonBlockingReferences(tx, [row.id]);
		tx.delete(pickupDays).where(ownRow).run();
		return { ok: true };
	});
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
// Refuses with 'assigned' while any of those generated days is a scheduled
// order's confirmed window, same as deleteSingleDay.
export async function deleteRecurringRule(id: number): Promise<DeletePickupDayResult> {
	return db.transaction((tx): DeletePickupDayResult => {
		const rule = tx.select({ id: pickupRecurringRules.id }).from(pickupRecurringRules).where(eq(pickupRecurringRules.id, id)).get();
		if (!rule) return { ok: false, error: 'not_found' };
		const dayIds = tx
			.select({ id: pickupDays.id })
			.from(pickupDays)
			.where(eq(pickupDays.recurringRuleId, id))
			.all()
			.map((row) => row.id);
		const orderCodes = assignedOrderCodes(dayIds, tx);
		if (orderCodes.length > 0) return { ok: false, error: 'assigned', orderCodes };
		releaseNonBlockingReferences(tx, dayIds);
		tx.delete(pickupRecurringRules).where(eq(pickupRecurringRules.id, id)).run();
		return { ok: true };
	});
}
