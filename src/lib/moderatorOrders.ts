import { and, asc, eq, gte, inArray, ne } from 'drizzle-orm';
import { db } from '../db/client';
import { orderItems, orders } from '../db/schema';
import { isForeignKeyViolation } from './db-errors';
import { getReservationAvailability } from './reservation';
import { lineQuantity, occupiedQuantity } from './availability';
import { RESERVING_STATUSES, type OrderStatus } from './orderStatus';
import { findWindowForSlot, type PickupDayRow } from './pickupDays';
import { timeNowOslo } from './dates';
import { hasSlotPassed, type OsloNow, type SlotKind } from './timeSlots';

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
	// The member's chosen pick-up / return times (orders.pickupTime / returnTime).
	pickupTime: string;
	returnTime: string;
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
		pickupTime: order.pickupTime,
		returnTime: order.returnTime,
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

// One side (pick-up on fromDate, return on toDate) of an order pending
// review: the member's chosen time and the pick-up window offering it, if
// one still does (see findWindowForSlot). Accepting assigns that window.
export interface AcceptTimeSide {
	kind: SlotKind;
	date: string;
	time: string;
	window: PickupDayRow | null;
}

export type AcceptBlocker =
	| { error: 'start_date_passed' }
	// No window on that day offers the member's time any more (a window was
	// deleted or changed since the order was placed).
	| { error: 'no_window'; kind: SlotKind; date: string; time: string }
	// The member's time is today and has already started.
	| { error: 'time_passed'; kind: SlotKind; date: string; time: string };

export interface AcceptReadiness {
	pickup: AcceptTimeSide;
	return: AcceptTimeSide;
	// Why accepting is impossible right now; empty when it can go ahead.
	blockers: AcceptBlocker[];
}

type Executor = Parameters<typeof findWindowForSlot>[2];
type SlottedOrder = { fromDate: string; toDate: string; pickupTime: string; returnTime: string };

function acceptSides(order: SlottedOrder, executor?: Executor): [AcceptTimeSide, AcceptTimeSide] {
	const side = (kind: SlotKind, date: string, time: string): AcceptTimeSide => ({
		kind,
		date,
		time,
		window: findWindowForSlot(date, time, executor) ?? null,
	});
	return [side('pickup', order.fromDate, order.pickupTime), side('return', order.toDate, order.returnTime)];
}

function acceptBlockers(order: SlottedOrder, sides: AcceptTimeSide[], now: OsloNow): AcceptBlocker[] {
	if (order.fromDate < now.date) return [{ error: 'start_date_passed' }];
	const blockers: AcceptBlocker[] = [];
	for (const { kind, date, time, window } of sides) {
		if (!window) blockers.push({ error: 'no_window', kind, date, time });
		else if (hasSlotPassed(date, time, now)) blockers.push({ error: 'time_passed', kind, date, time });
	}
	return blockers;
}

// What the review page shows and gates accepting on: the member's two times,
// the window offering each, and what blocks accepting. acceptOrder re-checks
// the same rules inside its transaction. `now` is the Oslo wall clock.
export function getAcceptReadiness(order: SlottedOrder, now: OsloNow = timeNowOslo()): AcceptReadiness {
	const [pickup, ret] = acceptSides(order);
	return { pickup, return: ret, blockers: acceptBlockers(order, [pickup, ret], now) };
}

export type AcceptOrderResult = { ok: true } | { ok: false; error: 'not_pending_review' } | ({ ok: false } & AcceptBlocker);

class AcceptRefusedError extends Error {
	constructor(public result: Exclude<AcceptOrderResult, { ok: true }>) {
		super(result.error);
	}
}

// Accepting confirms the member's times: inside one transaction it re-checks
// that the order is still requested, its pick-up date hasn't passed, and a
// pick-up window still offers each of its times (not yet started), then
// assigns those windows (pickupDayId / returnDayId, which #369 then protects
// from deletion) and moves the order to 'scheduled'. The moderator doesn't
// choose a window: the member's time already pins it down.
export async function acceptOrder(orderId: number, now: OsloNow = timeNowOslo()): Promise<AcceptOrderResult> {
	try {
		db.transaction((tx) => {
			const order = tx
				.select({ status: orders.status, fromDate: orders.fromDate, toDate: orders.toDate, pickupTime: orders.pickupTime, returnTime: orders.returnTime })
				.from(orders)
				.where(eq(orders.id, orderId))
				.get();
			if (order?.status !== 'requested') throw new AcceptRefusedError({ ok: false, error: 'not_pending_review' });
			const [pickup, ret] = acceptSides(order, tx);
			const [blocker] = acceptBlockers(order, [pickup, ret], now);
			if (blocker) throw new AcceptRefusedError({ ok: false, ...blocker });

			const result = tx
				.update(orders)
				.set({ status: 'scheduled', acceptedAt: new Date(), pickupDayId: pickup.window!.id, returnDayId: ret.window!.id })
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
