// Numbers behind /admin/stats. Pure functions (range parsing, bucketing,
// rankings, the GDPR rules) take plain rows so they can be tested without a
// db; the `load*` functions at the bottom fetch those rows.
//
// Definitions (also printed on the page):
// - A *rental* is an order that was handed out (activatedAt set). Requests
//   that were rejected, cancelled or never collected rented nothing.
// - Rental days for an item = quantity handed out × the order's booked days
//   (fromDate..toDate, inclusive) that fall inside the range.
// - Order flow counts each step on the date it happened, the same way the
//   admin hub's dials do (src/lib/rentalActivity.ts).
// - All dates are Oslo dates.
//
// Orders set aside by the board for events and trips aren't told apart from
// member rentals yet, so they count here too (tracked in a GitHub issue).
import { and, count, eq, gte, isNotNull, lte, or, type Column } from 'drizzle-orm';
import { db } from '../db/client';
import { items, orderItems, orders, users } from '../db/schema';
import { addDaysIso, daysInclusive, dateToIsoInOslo, isIsoDate } from './dates';
import { isoWeekNumber, weekRange } from './rentalActivity';

// ---------------------------------------------------------------------------
// Range
// ---------------------------------------------------------------------------

export const STATS_GROUPS = ['week', 'month', 'year'] as const;
export type StatsGroup = (typeof STATS_GROUPS)[number];

export const STATS_PRESETS = [
	{ id: '30d', label: 'Last 30 days', group: 'week' },
	{ id: '3m', label: 'Last 3 months', group: 'week' },
	{ id: '12m', label: 'Last 12 months', group: 'month' },
	{ id: 'ytd', label: 'This year', group: 'month' },
] as const satisfies readonly { id: string; label: string; group: StatsGroup }[];
export type StatsPresetId = (typeof STATS_PRESETS)[number]['id'];

export const DEFAULT_PRESET: StatsPresetId = '12m';

export interface StatsRange {
	/** Inclusive YYYY-MM-DD bounds. */
	from: string;
	to: string;
	group: StatsGroup;
	/** The preset the range came from, or null for a custom range. */
	preset: StatsPresetId | null;
}

/** `date` moved by whole calendar months, clamped to the target month's last day. */
export function addMonthsIso(date: string, months: number): string {
	const [y, m, d] = date.split('-').map(Number);
	const target = new Date(Date.UTC(y, m - 1 + months, 1));
	const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
	target.setUTCDate(Math.min(d, lastDay));
	return target.toISOString().slice(0, 10);
}

export function presetRange(id: StatsPresetId, today: string): { from: string; to: string } {
	switch (id) {
		case '30d':
			return { from: addDaysIso(today, -29), to: today };
		case '3m':
			return { from: addDaysIso(addMonthsIso(today, -3), 1), to: today };
		case '12m':
			// Whole months: the 1st of the month eleven months back, through today.
			return { from: `${addMonthsIso(today, -11).slice(0, 7)}-01`, to: today };
		case 'ytd':
			return { from: `${today.slice(0, 4)}-01-01`, to: today };
	}
}

function isGroup(value: string | null): value is StatsGroup {
	return value !== null && (STATS_GROUPS as readonly string[]).includes(value);
}

/**
 * Reads ?range=<preset> or ?from=&to=, plus ?group=, from the URL. Anything
 * missing or malformed falls back to the default preset, so a bad link
 * still shows a page. A custom range with from after to is swapped.
 */
export function parseStatsRange(params: URLSearchParams, today: string): StatsRange {
	const groupParam = params.get('group');
	const from = params.get('from') ?? '';
	const to = params.get('to') ?? '';
	if (isIsoDate(from) && isIsoDate(to)) {
		const [a, b] = from <= to ? [from, to] : [to, from];
		const group = isGroup(groupParam) ? groupParam : daysInclusive(a, b) <= 92 ? 'week' : daysInclusive(a, b) <= 3 * 366 ? 'month' : 'year';
		return { from: a, to: b, group, preset: null };
	}
	const preset = STATS_PRESETS.find((p) => p.id === params.get('range')) ?? STATS_PRESETS.find((p) => p.id === DEFAULT_PRESET)!;
	return { ...presetRange(preset.id, today), group: isGroup(groupParam) ? groupParam : preset.group, preset: preset.id };
}

// ---------------------------------------------------------------------------
// Buckets
// ---------------------------------------------------------------------------

export interface Bucket {
	key: string;
	/** Short axis label: "W49", "Dec", "2026". */
	label: string;
	/** Long label for tooltips and the table: "Week 49, 30 Nov – 6 Dec", "December 2026". */
	title: string;
	/** Inclusive bounds, clipped to the range. */
	from: string;
	to: string;
}

const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function dayMonth(date: string): string {
	return `${Number(date.slice(8, 10))} ${MONTH_SHORT[Number(date.slice(5, 7)) - 1]}`;
}

/** The bucket key `date` falls in: the week's Monday, "YYYY-MM" or "YYYY". */
export function bucketKey(date: string, group: StatsGroup): string {
	if (group === 'week') return weekRange(date).from;
	if (group === 'month') return date.slice(0, 7);
	return date.slice(0, 4);
}

/** Every bucket from range.from to range.to, in order, each clipped to the range. */
export function buildBuckets(range: { from: string; to: string; group: StatsGroup }): Bucket[] {
	const { from, to, group } = range;
	const spansYears = from.slice(0, 4) !== to.slice(0, 4);
	const buckets: Bucket[] = [];
	let start = from;
	while (start <= to) {
		let end: string;
		let label: string;
		let title: string;
		if (group === 'week') {
			const week = weekRange(start);
			end = week.to;
			const n = isoWeekNumber(week.from);
			label = `W${n}`;
			title = `Week ${n}, ${dayMonth(week.from)} – ${dayMonth(week.to)}`;
		} else if (group === 'month') {
			const [y, m] = start.split('-').map(Number);
			end = addDaysIso(addMonthsIso(`${start.slice(0, 7)}-01`, 1), -1);
			label = spansYears && m === 1 ? `Jan ${String(y).slice(2)}` : MONTH_SHORT[m - 1];
			title = `${MONTH_LONG[m - 1]} ${y}`;
		} else {
			end = `${start.slice(0, 4)}-12-31`;
			label = start.slice(0, 4);
			title = start.slice(0, 4);
		}
		const clippedEnd = end < to ? end : to;
		buckets.push({ key: bucketKey(start, group), label, title, from: start, to: clippedEnd });
		start = addDaysIso(clippedEnd, 1);
	}
	return buckets;
}

// ---------------------------------------------------------------------------
// Rentals: top items and pairs
// ---------------------------------------------------------------------------

export interface RentalLine {
	orderId: number;
	itemId: number;
	itemName: string;
	fromDate: string;
	toDate: string;
	/** Handed-out quantity (retrieved, else requested). */
	quantity: number;
}

export interface ItemRank {
	itemId: number;
	itemName: string;
	days: number;
	orders: number;
}

/** Days of [fromDate, toDate] inside [range.from, range.to]; 0 when they don't overlap. */
export function overlapDays(fromDate: string, toDate: string, range: { from: string; to: string }): number {
	const start = fromDate > range.from ? fromDate : range.from;
	const end = toDate < range.to ? toDate : range.to;
	return start > end ? 0 : daysInclusive(start, end);
}

/** Per item: rental days inside the range and the number of orders it was in. Unsorted. */
export function rankItems(lines: RentalLine[], range: { from: string; to: string }): ItemRank[] {
	const byItem = new Map<number, ItemRank & { orderIds: Set<number> }>();
	for (const line of lines) {
		if (line.quantity <= 0) continue;
		const days = overlapDays(line.fromDate, line.toDate, range);
		if (days === 0) continue;
		const rank = byItem.get(line.itemId) ?? { itemId: line.itemId, itemName: line.itemName, days: 0, orders: 0, orderIds: new Set<number>() };
		rank.days += days * line.quantity;
		rank.orderIds.add(line.orderId);
		rank.orders = rank.orderIds.size;
		byItem.set(line.itemId, rank);
	}
	return [...byItem.values()].map(({ orderIds: _orderIds, ...rank }) => rank);
}

/** The top `limit` by `key` (ties broken by the other measure, then name). */
export function topItems(ranks: ItemRank[], key: 'days' | 'orders', limit = 10): ItemRank[] {
	const other = key === 'days' ? 'orders' : 'days';
	return [...ranks]
		.sort((a, b) => b[key] - a[key] || b[other] - a[other] || a.itemName.localeCompare(b.itemName))
		.slice(0, limit);
}

export interface ItemPair {
	a: { id: number; name: string };
	b: { id: number; name: string };
	/** Orders in the range holding both items. */
	orders: number;
}

/** Item pairs by how many rentals in the range held both, most first. */
export function topPairs(lines: RentalLine[], range: { from: string; to: string }, limit = 10): ItemPair[] {
	const byOrder = new Map<number, Map<number, string>>();
	for (const line of lines) {
		if (line.quantity <= 0 || overlapDays(line.fromDate, line.toDate, range) === 0) continue;
		const order = byOrder.get(line.orderId) ?? new Map<number, string>();
		order.set(line.itemId, line.itemName);
		byOrder.set(line.orderId, order);
	}
	const pairs = new Map<string, ItemPair>();
	for (const order of byOrder.values()) {
		const ids = [...order.keys()].sort((x, y) => x - y);
		for (let i = 0; i < ids.length; i++) {
			for (let j = i + 1; j < ids.length; j++) {
				const key = `${ids[i]}:${ids[j]}`;
				const pair = pairs.get(key) ?? { a: { id: ids[i], name: order.get(ids[i])! }, b: { id: ids[j], name: order.get(ids[j])! }, orders: 0 };
				pair.orders += 1;
				pairs.set(key, pair);
			}
		}
	}
	return [...pairs.values()]
		.filter((pair) => pair.orders > 1)
		.sort((x, y) => y.orders - x.orders || x.a.name.localeCompare(y.a.name) || x.b.name.localeCompare(y.b.name))
		.slice(0, limit);
}

// ---------------------------------------------------------------------------
// Order flow
// ---------------------------------------------------------------------------

export const FLOW_EVENTS = ['requested', 'rejected', 'scheduled', 'active', 'returned'] as const;
export type FlowEvent = (typeof FLOW_EVENTS)[number];
export type FlowCounts = Record<FlowEvent, number>;

export const FLOW_EVENT_LABELS: Record<FlowEvent, string> = {
	requested: 'Requested',
	rejected: 'Rejected',
	scheduled: 'Scheduled',
	active: 'Handed out',
	returned: 'Returned',
};

export interface OrderEventRow {
	createdAt: Date;
	rejectedAt: Date | null;
	acceptedAt: Date | null;
	activatedAt: Date | null;
	returnedAt: Date | null;
}

const FLOW_COLUMN: Record<FlowEvent, keyof OrderEventRow> = {
	requested: 'createdAt',
	rejected: 'rejectedAt',
	scheduled: 'acceptedAt',
	active: 'activatedAt',
	returned: 'returnedAt',
};

export const emptyFlowCounts = (): FlowCounts => ({ requested: 0, rejected: 0, scheduled: 0, active: 0, returned: 0 });

export interface FlowRow {
	bucket: Bucket;
	counts: FlowCounts;
}

/** Each order step counted in the bucket of the Oslo date it happened on. */
export function orderFlow(rows: OrderEventRow[], buckets: Bucket[], group: StatsGroup): { rows: FlowRow[]; totals: FlowCounts } {
	const byKey = new Map(buckets.map((bucket) => [bucket.key, { bucket, counts: emptyFlowCounts() }]));
	const totals = emptyFlowCounts();
	const from = buckets[0]?.from ?? '';
	const to = buckets.at(-1)?.to ?? '';
	for (const row of rows) {
		for (const event of FLOW_EVENTS) {
			const at = row[FLOW_COLUMN[event]];
			if (!at) continue;
			const day = dateToIsoInOslo(at);
			if (day < from || day > to) continue;
			const entry = byKey.get(bucketKey(day, group));
			if (!entry) continue;
			entry.counts[event] += 1;
			totals[event] += 1;
		}
	}
	return { rows: [...byKey.values()], totals };
}

// ---------------------------------------------------------------------------
// Page views
// ---------------------------------------------------------------------------

export interface ViewsRow {
	bucket: Bucket;
	views: number;
	visits: number;
}

/** Daily page-view rows summed into buckets. `visits` sums daily unique visitors. */
export function bucketPageViews(daily: { day: string; views: number; visitors: number }[], buckets: Bucket[], group: StatsGroup): ViewsRow[] {
	const byKey = new Map(buckets.map((bucket) => [bucket.key, { bucket, views: 0, visits: 0 }]));
	for (const day of daily) {
		const entry = byKey.get(bucketKey(day.day, group));
		if (!entry || day.day < entry.bucket.from || day.day > entry.bucket.to) continue;
		entry.views += day.views;
		entry.visits += day.visitors;
	}
	return [...byKey.values()];
}

// ---------------------------------------------------------------------------
// Users and the GDPR check
// ---------------------------------------------------------------------------

/** Months since sign-up with no order before a member is flagged. */
export const NEVER_ORDERED_MONTHS = 6;
/** Months without a sign-in or an order before a member is flagged. */
export const INACTIVE_MONTHS = 12;

export type CheckReason = 'never_ordered' | 'inactive';

export const CHECK_REASON_LABELS: Record<CheckReason, string> = {
	never_ordered: `Joined ${NEVER_ORDERED_MONTHS}+ months ago, never ordered`,
	inactive: `No sign-in or order for ${INACTIVE_MONTHS}+ months`,
};

export interface UserActivityRow {
	id: string;
	name: string | null;
	email: string;
	createdAt: Date;
	lastSignInAt: Date | null;
	orderCount: number;
	lastOrderAt: Date | null;
	openOrders: number;
}

export interface UserToCheck extends UserActivityRow {
	/** Sign-in date, or the sign-up date for rows from before sign-ins were recorded. */
	lastSeenAt: Date;
	reasons: CheckReason[];
}

/**
 * Members whose data we should check we still need:
 * - signed up 6+ months ago and never placed an order, or
 * - no sign-in and no order for 12+ months.
 * A member with an open order (requested, scheduled or out) is never flagged:
 * we need their details to finish it. Oldest activity first.
 */
export function usersToCheck(rows: UserActivityRow[], today: string): UserToCheck[] {
	const neverOrderedCutoff = addMonthsIso(today, -NEVER_ORDERED_MONTHS);
	const inactiveCutoff = addMonthsIso(today, -INACTIVE_MONTHS);
	const flagged: UserToCheck[] = [];
	for (const row of rows) {
		if (row.openOrders > 0) continue;
		const lastSeenAt = row.lastSignInAt ?? row.createdAt;
		const reasons: CheckReason[] = [];
		if (row.orderCount === 0 && dateToIsoInOslo(row.createdAt) <= neverOrderedCutoff) reasons.push('never_ordered');
		const lastActive = row.lastOrderAt && row.lastOrderAt > lastSeenAt ? row.lastOrderAt : lastSeenAt;
		if (dateToIsoInOslo(lastActive) <= inactiveCutoff) reasons.push('inactive');
		if (reasons.length > 0) flagged.push({ ...row, lastSeenAt, reasons });
	}
	return flagged.sort((a, b) => a.lastSeenAt.getTime() - b.lastSeenAt.getTime() || a.email.localeCompare(b.email));
}

/** Members who signed in or ordered within the last INACTIVE_MONTHS (sign-up date stands in for a missing sign-in). */
export function countActiveUsers(rows: UserActivityRow[], today: string): number {
	const cutoff = addMonthsIso(today, -INACTIVE_MONTHS);
	return rows.filter((row) => {
		const seen = row.lastSignInAt ?? row.createdAt;
		const last = row.lastOrderAt && row.lastOrderAt > seen ? row.lastOrderAt : seen;
		return dateToIsoInOslo(last) > cutoff;
	}).length;
}

/** Sign-ups per bucket (by the Oslo date the user row was created). */
export function bucketSignUps(createdAt: Date[], buckets: Bucket[], group: StatsGroup): number[] {
	const index = new Map(buckets.map((bucket, i) => [bucket.key, i]));
	const counts = buckets.map(() => 0);
	for (const at of createdAt) {
		const day = dateToIsoInOslo(at);
		const i = index.get(bucketKey(day, group));
		if (i !== undefined && day >= buckets[i].from && day <= buckets[i].to) counts[i] += 1;
	}
	return counts;
}

// ---------------------------------------------------------------------------
// Loaders
// ---------------------------------------------------------------------------

/** A day of slack each side of the range covers the Oslo/UTC offset; the exact cut happens in Oslo dates. */
function utcBounds(range: { from: string; to: string }): { start: Date; end: Date } {
	return { start: new Date(`${addDaysIso(range.from, -1)}T00:00:00Z`), end: new Date(`${addDaysIso(range.to, 2)}T00:00:00Z`) };
}

/** Lines of every handed-out order whose booked dates overlap the range. */
export function loadRentalLines(range: { from: string; to: string }): RentalLine[] {
	return db
		.select({
			orderId: orders.id,
			itemId: orderItems.itemId,
			itemName: items.name,
			fromDate: orders.fromDate,
			toDate: orders.toDate,
			requestedQuantity: orderItems.requestedQuantity,
			retrievedQuantity: orderItems.retrievedQuantity,
		})
		.from(orderItems)
		.innerJoin(orders, eq(orders.id, orderItems.orderId))
		.innerJoin(items, eq(items.id, orderItems.itemId))
		.where(and(isNotNull(orders.activatedAt), lte(orders.fromDate, range.to), gte(orders.toDate, range.from)))
		.all()
		.map(({ requestedQuantity, retrievedQuantity, ...line }) => ({ ...line, quantity: retrievedQuantity ?? requestedQuantity }));
}

export function loadOrderEvents(range: { from: string; to: string }): OrderEventRow[] {
	const { start, end } = utcBounds(range);
	const within = (column: Column) => and(gte(column, start), lte(column, end));
	return db
		.select({
			createdAt: orders.createdAt,
			rejectedAt: orders.rejectedAt,
			acceptedAt: orders.acceptedAt,
			activatedAt: orders.activatedAt,
			returnedAt: orders.returnedAt,
		})
		.from(orders)
		.where(
			or(
				within(orders.createdAt),
				within(orders.rejectedAt),
				within(orders.acceptedAt),
				within(orders.activatedAt),
				within(orders.returnedAt),
			),
		)
		.all();
}

const OPEN_STATUSES = new Set(['requested', 'scheduled', 'active']);

/** Every user with their order activity, for the GDPR check. */
export function loadUserActivity(): UserActivityRow[] {
	const userRows = db
		.select({ id: users.id, name: users.name, email: users.email, createdAt: users.createdAt, lastSignInAt: users.lastSignInAt })
		.from(users)
		.all();
	const orderRows = db.select({ userId: orders.userId, status: orders.status, createdAt: orders.createdAt }).from(orders).all();
	const byUser = new Map<string, { orderCount: number; lastOrderAt: Date | null; openOrders: number }>();
	for (const order of orderRows) {
		const entry = byUser.get(order.userId) ?? { orderCount: 0, lastOrderAt: null, openOrders: 0 };
		entry.orderCount += 1;
		if (!entry.lastOrderAt || order.createdAt > entry.lastOrderAt) entry.lastOrderAt = order.createdAt;
		if (OPEN_STATUSES.has(order.status)) entry.openOrders += 1;
		byUser.set(order.userId, entry);
	}
	return userRows.map((user) => ({ ...user, ...(byUser.get(user.id) ?? { orderCount: 0, lastOrderAt: null, openOrders: 0 }) }));
}

export function countUsers(): number {
	return db.select({ n: count() }).from(users).get()?.n ?? 0;
}
