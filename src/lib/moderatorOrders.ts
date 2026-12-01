import { and, asc, eq, gte, inArray, ne } from 'drizzle-orm';
import { db } from '../db/client';
import { orderItems, orders } from '../db/schema';
import { isForeignKeyViolation } from './db-errors';
import { getReservationAvailability } from './reservation';
import { lineQuantity, occupiedQuantity } from './availability';
import { RESERVING_STATUSES, type OrderStatus } from './orderStatus';
import { findOverlappingWindows, type OverlappingWindow } from './pickupDays';
import { getOrderTimeRanges } from './orderTimeRanges';
import { timeNowOslo } from './dates';
import type { TimeRange, TimeRangeKind } from './timeRanges';

// Moderator-side order operations — kept separate from member-side
// src/lib/orders.ts (createOrder/deleteOrder/
// rescheduleOrder), which only ever acts on an order its caller owns.
// Everything here acts across all members' orders, gated by
// requireModerator() (src/lib/http.ts) at the API-route layer.

export interface OrderDetailItem {
	orderItemId: number;
	itemId: number;
	itemName: string;
	itemImageUrl: string | null;
	requestedQuantity: number;
	retrievedQuantity: number | null;
	// Pulled from rotation — item.archived, or its assigned product is no
	// longer published (or it has no product at all: no trustworthy product
	// context left to vouch for it).
	archived: boolean;
	// Peak concurrent demand from other requested/active orders exceeds
	// stock for this order's own [fromDate, toDate] — see
	// src/lib/reservation.ts's getReservationAvailability.
	doubleBooked: boolean;
}

export interface OrderDetail {
	id: number;
	orderCode: string;
	userId: string;
	userName: string | null;
	userEmail: string;
	status: OrderStatus;
	fromDate: string;
	toDate: string;
	note: string | null;
	contactName: string;
	contactEmail: string;
	contactMobile: string | null;
	hasUnpaidFees: boolean | null;
	userIsMember: boolean | null;
	disclaimerAcceptedAt: Date | null;
	acceptedAt: Date | null;
	activatedAt: Date | null;
	returnedAt: Date | null;
	rejectedAt: Date | null;
	rejectedReason: string | null;
	cancelledAt: Date | null;
	confirmedByUserId: string | null;
	returnedByUserId: string | null;
	items: OrderDetailItem[];
}

// getOrderDetail/getOrderDetailByCode below share this exact `with` shape —
// only the WHERE clause differs. Drizzle's relational query builder infers
// its result type from the inline `with` config, so RawOrderDetail is
// derived from one concrete call (queryOrderDetailById) rather than trying
// to factor the query itself out behind a generic `where` parameter, which
// loses that inference.
function queryOrderDetailById(orderId: number) {
	return db.query.orders.findFirst({
		where: (t, { eq: eqCol }) => eqCol(t.id, orderId),
		with: {
			user: true,
			orderItems: { with: { item: { with: { product: true } } } },
		},
	});
}

type RawOrderDetail = NonNullable<Awaited<ReturnType<typeof queryOrderDetailById>>>;

function toOrderDetail(order: RawOrderDetail): OrderDetail {
	const availabilities = getReservationAvailability(
		{ from: order.fromDate, to: order.toDate },
		order.orderItems.map((oi) => ({ itemId: oi.itemId, quantity: lineQuantity(oi) })),
		order.id,
	);
	const availableByItemId = new Map(availabilities.map((a) => [a.itemId, a.available]));

	return {
		id: order.id,
		orderCode: order.orderCode,
		userId: order.userId,
		userName: order.user.name,
		userEmail: order.user.email,
		status: order.status,
		fromDate: order.fromDate,
		toDate: order.toDate,
		note: order.note,
		contactName: order.contactName,
		contactEmail: order.contactEmail,
		contactMobile: order.contactMobile,
		hasUnpaidFees: order.hasUnpaidFees,
		userIsMember: order.userIsMember,
		disclaimerAcceptedAt: order.disclaimerAcceptedAt,
		acceptedAt: order.acceptedAt,
		activatedAt: order.activatedAt,
		returnedAt: order.returnedAt,
		rejectedAt: order.rejectedAt,
		rejectedReason: order.rejectedReason,
		cancelledAt: order.cancelledAt,
		confirmedByUserId: order.confirmedByUserId,
		returnedByUserId: order.returnedByUserId,
		items: order.orderItems.map((oi) => ({
			orderItemId: oi.id,
			itemId: oi.itemId,
			itemName: oi.item.name,
			itemImageUrl: oi.item.imageUrl,
			requestedQuantity: oi.requestedQuantity,
			retrievedQuantity: oi.retrievedQuantity,
			archived: oi.item.archived || oi.item.product?.status !== 'published',
			doubleBooked: !(availableByItemId.get(oi.itemId) ?? true),
		})),
	};
}

export async function getOrderDetail(orderId: number): Promise<OrderDetail | null> {
	const order = await queryOrderDetailById(orderId);
	return order ? toOrderDetail(order) : null;
}

export async function getOrderDetailByCode(orderCode: string): Promise<OrderDetail | null> {
	const order = await db.query.orders.findFirst({
		where: (t, { eq: eqCol }) => eqCol(t.orderCode, orderCode),
		with: {
			user: true,
			orderItems: { with: { item: { with: { product: true } } } },
		},
	});
	return order ? toOrderDetail(order) : null;
}

// Code-only lookup for reject.ts's blank_reason redirect, which needs to
// bounce back to the order's (code-keyed) review page but only has the
// numeric id from its own route param.
export async function getOrderCodeById(orderId: number): Promise<string | null> {
	const order = await db.query.orders.findFirst({
		where: (t, { eq: eqCol }) => eqCol(t.id, orderId),
		columns: { orderCode: true },
	});
	return order?.orderCode ?? null;
}

// Id-only lookup for the retrieve form (src/pages/api/moderator/retrieve.ts),
// which only needs the id to redirect to the hub page — that page immediately
// re-runs getOrderDetail(id) itself, so doing the full joins + availability
// computation here too would run them twice per lookup for no reason.
export async function getOrderIdByCode(orderCode: string): Promise<number | null> {
	const order = await db.query.orders.findFirst({
		where: (t, { eq: eqCol }) => eqCol(t.orderCode, orderCode),
		columns: { id: true },
	});
	return order?.id ?? null;
}

// Gate shared by acceptOrder/rejectOrder: an order is pending review only
// while its status is still 'requested'. Re-POSTing
// against an order that's since moved on (accepted by another moderator tab,
// rejected, or further along) always fails this WHERE clause, so
// `result.changes === 0` alone (no separate pre-read) tells us whether the
// action actually applied — same "let the WHERE clause be the check"
// pattern as src/lib/orders.ts's deleteOrder.
const PENDING_REVIEW_WHERE = (orderId: number) =>
	and(eq(orders.id, orderId), eq(orders.status, 'requested'));

// One side (pick-up on fromDate, return on toDate) of what the review page
// offers a moderator (#343): the member's requested ranges and the windows
// on that date overlapping them that a moderator can still confirm, best
// match (largest overlap) first.
export interface AcceptTimeOption {
	kind: TimeRangeKind;
	date: string;
	ranges: TimeRange[];
	windows: OverlappingWindow[];
	// Overlapping windows left out of `windows` because they already ended
	// (earlier today), so the page can say why none are offered.
	endedWindowCount: number;
}

export type AcceptBlocker =
	| { error: 'start_date_passed' }
	// The member gave no ranges for this side (e.g. an order from before
	// time ranges existed), so there's nothing to match a window against.
	| { error: 'no_time_ranges'; kind: TimeRangeKind; date: string }
	| { error: 'no_overlapping_window'; kind: TimeRangeKind; date: string }
	// There were overlapping windows today, but every one has ended.
	| { error: 'windows_ended'; kind: TimeRangeKind; date: string }
	// Same-day rental: no return window ends after a pick-up window starts.
	| { error: 'return_before_pickup'; date: string };

export interface AcceptReadiness {
	pickup: AcceptTimeOption;
	return: AcceptTimeOption;
	// Why accepting is impossible right now; empty when it can go ahead.
	blockers: AcceptBlocker[];
}

type Executor = Parameters<typeof findOverlappingWindows>[2];
type OsloNow = { date: string; time: string };

// A window that is over (an earlier date, or earlier today) can't be
// confirmed: the member would be told to come at a time that has passed.
export function hasWindowEnded(window: { date: string; endTime: string }, now: OsloNow): boolean {
	return window.date < now.date || (window.date === now.date && window.endTime <= now.time);
}

// On a same-day rental the return window must end after the pick-up window
// starts — the same rule validateOrderTimeRanges applies to the member's
// own ranges. Different dates always pass.
export function isReturnAfterPickup(pickup: { date: string; startTime: string }, ret: { date: string; endTime: string }): boolean {
	return pickup.date !== ret.date || ret.endTime > pickup.startTime;
}

function acceptTimeOption(kind: TimeRangeKind, date: string, ranges: TimeRange[], now: OsloNow, executor?: Executor): AcceptTimeOption {
	const overlapping = findOverlappingWindows(date, ranges, executor);
	const windows = overlapping.filter((window) => !hasWindowEnded(window, now));
	return { kind, date, ranges, windows, endedWindowCount: overlapping.length - windows.length };
}

function optionBlocker(option: AcceptTimeOption, now: OsloNow): AcceptBlocker | null {
	// A past date is covered by start_date_passed (toDate >= fromDate).
	if (option.date < now.date) return null;
	if (option.ranges.length === 0) return { error: 'no_time_ranges', kind: option.kind, date: option.date };
	if (option.windows.length > 0) return null;
	if (option.endedWindowCount > 0) return { error: 'windows_ended', kind: option.kind, date: option.date };
	return { error: 'no_overlapping_window', kind: option.kind, date: option.date };
}

// What the review page needs to offer, and gate, accepting an order (#343).
// acceptOrder re-checks the same rules inside its transaction. `now` is the
// Oslo wall clock (timeNowOslo).
export function getAcceptReadiness(order: { id: number; fromDate: string; toDate: string }, now: OsloNow = timeNowOslo()): AcceptReadiness {
	const ranges = getOrderTimeRanges(order.id);
	const pickup = acceptTimeOption('pickup', order.fromDate, ranges.pickup, now);
	const ret = acceptTimeOption('return', order.toDate, ranges.return, now);
	const blockers: AcceptBlocker[] = [];
	if (order.fromDate < now.date) blockers.push({ error: 'start_date_passed' });
	for (const option of [pickup, ret]) {
		const blocker = optionBlocker(option, now);
		if (blocker) blockers.push(blocker);
	}

	// Same-day rental: only offer return windows that can follow some
	// pick-up window, and list the ones that follow the pre-selected (best)
	// pick-up window first, so the page's default pair is always valid.
	if (order.fromDate === order.toDate && pickup.windows.length > 0 && ret.windows.length > 0) {
		const possible = ret.windows.filter((w) => pickup.windows.some((p) => isReturnAfterPickup(p, w)));
		const best = pickup.windows[0];
		ret.windows = [...possible.filter((w) => isReturnAfterPickup(best, w)), ...possible.filter((w) => !isReturnAfterPickup(best, w))];
		if (ret.windows.length === 0) blockers.push({ error: 'return_before_pickup', date: order.toDate });
	}
	return { pickup, return: ret, blockers };
}

export type AcceptOrderInput = { pickupDayId: number | null; returnDayId: number | null };

export type AcceptOrderResult =
	| { ok: true }
	| { ok: false; error: 'not_pending_review' }
	| { ok: false; error: 'start_date_passed' }
	// The chosen window is missing, on another date than fromDate / toDate,
	// or doesn't overlap any of the member's ranges for that side.
	| { ok: false; error: 'invalid_window'; kind: TimeRangeKind }
	// The chosen window has already ended (earlier today).
	| { ok: false; error: 'window_ended'; kind: TimeRangeKind }
	// Same-day rental whose chosen return window ends before the chosen
	// pick-up window starts.
	| { ok: false; error: 'return_before_pickup' };

class AcceptRefusedError extends Error {
	constructor(public result: Exclude<AcceptOrderResult, { ok: true }>) {
		super(result.error);
	}
}

// Accepting confirms a pick-up and a return window for the order (#343):
// both are required, each must be a pick-up window on the right date
// (fromDate / toDate) that overlaps one of the member's requested ranges for
// that side and hasn't ended yet, on a same-day rental the return window
// must end after the pick-up window starts, and the pick-up date must not
// have passed. All of it is re-checked inside the transaction that sets the
// windows and moves the order to 'scheduled', so a window deleted or an
// order changed in between can't slip through.
export async function acceptOrder(orderId: number, input: AcceptOrderInput, now: OsloNow = timeNowOslo()): Promise<AcceptOrderResult> {
	try {
		db.transaction((tx) => {
			const order = tx
				.select({ id: orders.id, status: orders.status, fromDate: orders.fromDate, toDate: orders.toDate })
				.from(orders)
				.where(eq(orders.id, orderId))
				.get();
			if (order?.status !== 'requested') throw new AcceptRefusedError({ ok: false, error: 'not_pending_review' });
			if (order.fromDate < now.date) throw new AcceptRefusedError({ ok: false, error: 'start_date_passed' });

			const ranges = getOrderTimeRanges(order.id, tx);
			const pickup = chosenWindow('pickup', input.pickupDayId, order.fromDate, ranges.pickup, now, tx);
			const ret = chosenWindow('return', input.returnDayId, order.toDate, ranges.return, now, tx);
			if (!isReturnAfterPickup(pickup, ret)) throw new AcceptRefusedError({ ok: false, error: 'return_before_pickup' });

			const result = tx
				.update(orders)
				.set({ status: 'scheduled', acceptedAt: new Date(), pickupDayId: pickup.id, returnDayId: ret.id })
				.where(PENDING_REVIEW_WHERE(orderId))
				.run();
			if (result.changes === 0) throw new AcceptRefusedError({ ok: false, error: 'not_pending_review' });
		});
	} catch (err) {
		if (err instanceof AcceptRefusedError) return err.result;
		throw err;
	}
	return { ok: true };
}

// The window a moderator picked for one side, or a refusal. findOverlappingWindows
// only returns windows on `date` that overlap a range, so membership covers
// the id, date and overlap rules at once.
function chosenWindow(kind: TimeRangeKind, dayId: number | null, date: string, ranges: TimeRange[], now: OsloNow, executor: Executor): OverlappingWindow {
	const window = dayId === null ? undefined : findOverlappingWindows(date, ranges, executor).find((w) => w.id === dayId);
	if (!window) throw new AcceptRefusedError({ ok: false, error: 'invalid_window', kind });
	if (hasWindowEnded(window, now)) throw new AcceptRefusedError({ ok: false, error: 'window_ended', kind });
	return window;
}

export type RejectOrderResult = { ok: true } | { ok: false; error: 'not_pending_review' } | { ok: false; error: 'blank_reason' };

export async function rejectOrder(orderId: number, reason: string): Promise<RejectOrderResult> {
	const trimmedReason = reason.trim();
	if (!trimmedReason) {
		return { ok: false, error: 'blank_reason' };
	}
	const result = db
		.update(orders)
		.set({ status: 'rejected', rejectedAt: new Date(), rejectedReason: trimmedReason })
		.where(PENDING_REVIEW_WHERE(orderId))
		.run();
	return result.changes > 0 ? { ok: true } : { ok: false, error: 'not_pending_review' };
}

// confirmedByUserId/returnedByUserId below are FK columns sourced from an
// ambient session id (locals.user!.id) rather than a freshly-looked-up row.
// Not reachable in normal operation — every caller is already
// requireModerator()-gated, and upsertUser guarantees that row exists — but
// isForeignKeyViolation (src/lib/db-errors.ts) is caught defensively below
// so a bad id surfaces as a clean result instead of an unhandled 500.

// Thrown inside confirmRetrieval's transaction when the order isn't (still)
// eligible — caught outside and turned into a result rather than a 500.
class NotAcceptableError extends Error {
	constructor() {
		super('not_acceptable');
	}
}

// Thrown when a submitted quantity is out of bounds for its line — should
// only ever happen on a stale/tampered POST, since the confirm count page's
// own mismatch loop (src/pages/moderator/confirm/[id]/count.astro) already
// enforces an exact match against each line's target before submitting here.
class QuantityExceedsRequestedError extends Error {
	constructor() {
		super('quantity_exceeds_requested');
	}
}

export type ConfirmRetrievalResult =
	| { ok: true }
	| { ok: false; error: 'not_acceptable' }
	| { ok: false; error: 'quantity_exceeds_requested' }
	| { ok: false; error: 'moderator_not_found' };

// Called only once the confirm count page's mismatch loop has already
// confirmed every line's blind count equals its target (requestedQuantity,
// or the moderator's explicit reduced target for a line flagged
// unavailable) — this is the final write, not where matching is decided.
// The per-line bounds check below is defense-in-depth against a
// stale/tampered POST, not the normal path.
export async function confirmRetrieval(
	orderId: number,
	moderatorUserId: string,
	retrieved: { orderItemId: number; quantity: number }[],
): Promise<ConfirmRetrievalResult> {
	try {
		db.transaction((tx) => {
			const order = tx
				.select({ status: orders.status })
				.from(orders)
				.where(eq(orders.id, orderId))
				.get();
			if (!order || order.status !== 'scheduled') {
				throw new NotAcceptableError();
			}

			const lines = tx
				.select({ id: orderItems.id, requestedQuantity: orderItems.requestedQuantity })
				.from(orderItems)
				.where(eq(orderItems.orderId, orderId))
				.all();
			const requestedById = new Map(lines.map((line) => [line.id, line.requestedQuantity]));

			for (const line of retrieved) {
				const requestedQuantity = requestedById.get(line.orderItemId);
				if (requestedQuantity === undefined || line.quantity < 0 || line.quantity > requestedQuantity) {
					throw new QuantityExceedsRequestedError();
				}
			}

			for (const line of retrieved) {
				tx.update(orderItems).set({ retrievedQuantity: line.quantity }).where(eq(orderItems.id, line.orderItemId)).run();
			}
			tx.update(orders)
				.set({ status: 'active', activatedAt: new Date(), confirmedByUserId: moderatorUserId })
				.where(eq(orders.id, orderId))
				.run();
		});
	} catch (err) {
		if (err instanceof NotAcceptableError) return { ok: false, error: 'not_acceptable' };
		if (err instanceof QuantityExceedsRequestedError) return { ok: false, error: 'quantity_exceeds_requested' };
		if (isForeignKeyViolation(err)) return { ok: false, error: 'moderator_not_found' };
		throw err;
	}
	return { ok: true };
}

export type MarkReturnedResult = { ok: true } | { ok: false; error: 'not_active' } | { ok: false; error: 'moderator_not_found' };

export async function markReturned(orderId: number, moderatorUserId: string): Promise<MarkReturnedResult> {
	try {
		const result = db
			.update(orders)
			.set({ status: 'returned', returnedAt: new Date(), returnedByUserId: moderatorUserId })
			.where(and(eq(orders.id, orderId), eq(orders.status, 'active')))
			.run();
		return result.changes > 0 ? { ok: true } : { ok: false, error: 'not_active' };
	} catch (err) {
		if (isForeignKeyViolation(err)) return { ok: false, error: 'moderator_not_found' };
		throw err;
	}
}

export interface FollowingRentalWarning {
	itemId: number;
	itemName: string;
	followingOrderId: number;
	followingOrderCode: string;
	followingFromDate: string;
}

// If this order isn't returned by its stated toDate, does that break
// another already-placed order? For each item in this order, look at other
// requested/scheduled/active orders (excluding this one) containing the same
// item with fromDate >= this order's toDate (scheduled to start on or after
// this order's own return day), nearest one first. For each candidate, check
// its own availability via getReservationAvailability — deliberately NOT
// excluding this order from that sweep (excludeOrderId is the candidate's
// own id, not this order's), since the whole point is that this order is
// still requested/scheduled/active in the DB and therefore still counted as
// consuming stock through its own toDate. If that comes back unavailable
// for the shared item, this order is a contributing cause.
export async function getFollowingRentalWorries(orderId: number): Promise<FollowingRentalWarning[]> {
	const order = await db.query.orders.findFirst({
		where: (t, { eq: eqCol }) => eqCol(t.id, orderId),
		with: { orderItems: { with: { item: true } } },
	});
	if (!order) return [];

	const warnings: FollowingRentalWarning[] = [];
	for (const oi of order.orderItems) {
		// No `await`: better-sqlite3 runs `.all()` synchronously. If the driver is
		// ever swapped for an async one, this must become `await` again.
		const candidates = db
			.select({
				orderId: orders.id,
				orderCode: orders.orderCode,
				fromDate: orders.fromDate,
				toDate: orders.toDate,
				quantity: occupiedQuantity,
			})
			.from(orderItems)
			.innerJoin(orders, eq(orderItems.orderId, orders.id))
			.where(
				and(
					eq(orderItems.itemId, oi.itemId),
					inArray(orders.status, RESERVING_STATUSES),
					gte(orders.fromDate, order.toDate),
					ne(orders.id, order.id),
				),
			)
			.orderBy(asc(orders.fromDate))
			.all();

		for (const candidate of candidates) {
			const [availability] = getReservationAvailability(
				{ from: candidate.fromDate, to: candidate.toDate },
				[{ itemId: oi.itemId, quantity: candidate.quantity }],
				candidate.orderId,
			);
			if (availability && !availability.available) {
				warnings.push({
					itemId: oi.itemId,
					itemName: oi.item.name,
					followingOrderId: candidate.orderId,
					followingOrderCode: candidate.orderCode,
					followingFromDate: candidate.fromDate,
				});
				break; // nearest problematic candidate for this item is enough
			}
		}
	}
	return warnings;
}
