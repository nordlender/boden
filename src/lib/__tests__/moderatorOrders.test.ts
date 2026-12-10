import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { vi } from 'vitest';
import type { OrderStatus } from '../orderStatus';
import {
	acceptOrder,
	confirmRetrieval,
	getAcceptReadiness,
	getFollowingRentalWorries,
	getOrderDetail,
	getOrderIdByCode,
	markReturned,
	rejectOrder,
} from '../moderatorOrders';
import { getAllOrderRows } from '../orders';

// Availability treats an active order past its toDate as overdue and extends
// it week by week up to "today" (src/lib/availability.ts), so pin the clock
// before every fixture date below — otherwise results would drift as real
// time passes. Only Date is faked; timers stay real.
beforeAll(() => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(new Date('2026-05-01T12:00:00Z'));
});
afterAll(() => {
	vi.useRealTimers();
});

// Deterministic ids from the seed below (sqlite autoincrement starts at 1
// per table per in-memory db instance, same convention as orders.test.ts):
const ITEM_AVAILABLE_ID = 1;
const ITEM_ARCHIVED_ID = 2;
const ITEM_HIDDEN_PRODUCT_ID = 3;
const ITEM_DOUBLE_BOOK_ID = 4;
const ITEM_FOLLOWING_ID = 5;
const ITEM_PARTIAL_ID = 6;
const ITEM_PARTIAL_FOLLOWING_ID = 7;

vi.mock('../../db/client', async () => {
	const { createTestDb, insertItems } = await import('../../db/testDb');
	const schema = await import('../../db/schema');

	const db = createTestDb();

	const [category] = await db.insert(schema.categories).values({ name: 'Test', slug: 'test' }).returning();
	const [productPublished] = await db
		.insert(schema.products)
		.values({ slug: 'published-product', title: 'Published Product', categoryId: category.id, status: 'published' })
		.returning();
	const [productHidden] = await db
		.insert(schema.products)
		.values({ slug: 'hidden-product', title: 'Hidden Product', categoryId: category.id, status: 'hidden' })
		.returning();

	await insertItems(db, { productId: productPublished.id, slug: 'available', name: 'Available Item', stockCount: 5, archived: false });
	await insertItems(db, { productId: productPublished.id, slug: 'archived', name: 'Archived Item', stockCount: 5, archived: true });
	await insertItems(db, { productId: productHidden.id, slug: 'hidden-product-item', name: 'Hidden Product Item', stockCount: 5, archived: false });
	await insertItems(db, { productId: productPublished.id, slug: 'double-book', name: 'Double Book Item', stockCount: 1, archived: false });
	await insertItems(db, { productId: productPublished.id, slug: 'following', name: 'Following Item', stockCount: 1, archived: false });
	await insertItems(db, { productId: productPublished.id, slug: 'partial', name: 'Partial Item', stockCount: 3, archived: false });
	await insertItems(db, { productId: productPublished.id, slug: 'partial-following', name: 'Partial Following Item', stockCount: 3, archived: false });

	await db.insert(schema.users).values({ id: 'member-1', name: 'Member', email: 'member@example.com' });
	await db.insert(schema.users).values({ id: 'moderator-1', name: 'Moderator', email: 'moderator@example.com' });

	// Fully books ITEM_DOUBLE_BOOK_ID's only unit for 2026-03-01..2026-03-05,
	// so any order under test sharing that item/range comes back doubleBooked.
	const [competingOrder] = await db
		.insert(schema.orders)
		.values({ pickupTime: '18:00', returnTime: '19:00', orderCode: 'COMPETE', userId: 'member-1', fromDate: '2026-03-01', toDate: '2026-03-05' })
		.returning();
	// itemId 4 = the "Double Book Item" inserted above (see the module-level
	// ITEM_DOUBLE_BOOK_ID comment) — hardcoded rather than referencing that
	// const directly: vi.mock's factory is hoisted above this file's own
	// top-level const declarations, so it can't see them at call time.
	await db.insert(schema.orderItems).values({ orderId: competingOrder.id, itemId: 4, requestedQuantity: 1 });

	return { db };
});

const CONTACT = { contactName: 'Test Member', contactEmail: 'member@example.com', contactMobile: null };

// Inserts a fresh order + single-line orderItems row for one test's own
// scenario, so mutating tests (accept/reject/confirm/return) never step on
// each other or on the shared fixtures above.
async function seedOrder(opts: {
	itemId: number;
	requestedQuantity?: number;
	retrievedQuantity?: number | null;
	fromDate?: string;
	toDate?: string;
	status?: OrderStatus;
	acceptedAt?: Date | null;
	rejectedAt?: Date | null;
	pickupTime?: string;
	returnTime?: string;
}) {
	const { db } = await import('../../db/client');
	const schema = await import('../../db/schema');
	const orderCode = Math.random().toString(36).slice(2, 8).toUpperCase();
	const [order] = await db
		.insert(schema.orders)
		.values({
			pickupTime: opts.pickupTime ?? '18:00',
			returnTime: opts.returnTime ?? '19:00',
			orderCode,
			userId: 'member-1',
			fromDate: opts.fromDate ?? '2026-04-01',
			toDate: opts.toDate ?? '2026-04-05',
			status: opts.status ?? 'requested',
			acceptedAt: opts.acceptedAt ?? null,
			rejectedAt: opts.rejectedAt ?? null,
			...CONTACT,
		})
		.returning();
	const [orderItem] = await db
		.insert(schema.orderItems)
		.values({ orderId: order.id, itemId: opts.itemId, requestedQuantity: opts.requestedQuantity ?? 1, retrievedQuantity: opts.retrievedQuantity ?? null })
		.returning();
	return { orderId: order.id, orderItemId: orderItem.id, orderCode: order.orderCode };
}

describe('getOrderDetail — availability flags', () => {
	it('flags an archived item as archived', async () => {
		const { orderId } = await seedOrder({ itemId: ITEM_ARCHIVED_ID });
		const detail = await getOrderDetail(orderId);
		expect(detail?.items[0].archived).toBe(true);
		expect(detail?.items[0].doubleBooked).toBe(false);
	});

	it('flags an item whose assigned product is not published as archived', async () => {
		const { orderId } = await seedOrder({ itemId: ITEM_HIDDEN_PRODUCT_ID });
		const detail = await getOrderDetail(orderId);
		expect(detail?.items[0].archived).toBe(true);
	});

	it('flags an item fully booked by another order over the same range as doubleBooked', async () => {
		const { orderId } = await seedOrder({ itemId: ITEM_DOUBLE_BOOK_ID, fromDate: '2026-03-02', toDate: '2026-03-04' });
		const detail = await getOrderDetail(orderId);
		expect(detail?.items[0].doubleBooked).toBe(true);
		expect(detail?.items[0].archived).toBe(false);
	});

	it('counts a partially handed-out line by its retrieved quantity, not its requested one', async () => {
		// Stock 3: this active order requested 3 but only 1 was handed out, and
		// another order holds 2 on the same days — 1 + 2 fits, so not overbooked.
		const range = { fromDate: '2026-07-01', toDate: '2026-07-05' };
		const { orderId } = await seedOrder({ itemId: ITEM_PARTIAL_ID, requestedQuantity: 3, retrievedQuantity: 1, status: 'active', acceptedAt: new Date(), ...range });
		await seedOrder({ itemId: ITEM_PARTIAL_ID, requestedQuantity: 2, status: 'scheduled', acceptedAt: new Date(), ...range });
		const detail = await getOrderDetail(orderId);
		expect(detail?.items[0].doubleBooked).toBe(false);
	});

	it('flags neither for an available, published, non-competing item', async () => {
		// Own dates: the other tests book this item on seedOrder's default
		// range, so sharing it would make the result depend on test order.
		const { orderId } = await seedOrder({ itemId: ITEM_AVAILABLE_ID, fromDate: '2026-10-01', toDate: '2026-10-03' });
		const detail = await getOrderDetail(orderId);
		expect(detail?.items[0].archived).toBe(false);
		expect(detail?.items[0].doubleBooked).toBe(false);
	});
});

describe('getOrderIdByCode', () => {
	it('returns the order id for an existing code', async () => {
		const { orderId, orderCode } = await seedOrder({ itemId: ITEM_AVAILABLE_ID });
		expect(await getOrderIdByCode(orderCode)).toBe(orderId);
	});

	it('returns null for a code that does not exist', async () => {
		expect(await getOrderIdByCode('NOSUCH')).toBeNull();
	});
});

describe('acceptOrder (#343)', () => {
	// Each call gets its own dates (pick-up day N, return N+2, next order N+4, from
	// 2026-06-10 on; the clock is pinned to 2026-05-01), so windows seeded by
	// one test never offer another's order's times.
	let seq = 0;
	async function seedAcceptable() {
		const { addDaysIso } = await import('../dates');
		const fromDate = addDaysIso('2026-06-10', 4 * seq);
		const toDate = addDaysIso(fromDate, 2);
		seq += 1;
		const { db } = await import('../../db/client');
		const schema = await import('../../db/schema');
		const seeded = await seedOrder({ itemId: ITEM_AVAILABLE_ID, fromDate, toDate, pickupTime: '18:30', returnTime: '11:15' });
		const window = async (date: string, startTime: string, endTime: string) =>
			(await db.insert(schema.pickupDays).values({ date, startTime, endTime, userId: 'moderator-1' }).returning())[0].id;
		return {
			...seeded,
			fromDate,
			toDate,
			// Offers 18:30 (as does the later-starting overlap below), one that
			// doesn't, and the return day's.
			pickupWindow: await window(fromDate, '18:00', '20:00'),
			overlappingWindow: await window(fromDate, '18:30', '21:00'),
			otherWindow: await window(fromDate, '12:00', '13:00'),
			returnWindow: await window(toDate, '11:00', '13:00'),
		};
	}
	const times = (order: { fromDate: string; toDate: string }, pickupTime = '18:30', returnTime = '11:15') => ({ ...order, pickupTime, returnTime });

	it("shows the window offering each of the member's times, with nothing blocking", async () => {
		const order = await seedAcceptable();
		const readiness = getAcceptReadiness(times(order), { date: '2026-05-01', time: '12:00' });
		// Of two windows offering 18:30, the earlier-starting one.
		expect(readiness.pickup).toMatchObject({ kind: 'pickup', date: order.fromDate, time: '18:30', window: { id: order.pickupWindow } });
		expect(readiness.return).toMatchObject({ kind: 'return', date: order.toDate, time: '11:15', window: { id: order.returnWindow } });
		expect(readiness.blockers).toEqual([]);
	});

	it('blocks a time no window offers any more', async () => {
		const order = await seedAcceptable();
		const readiness = getAcceptReadiness(times(order, '14:00'), { date: '2026-05-01', time: '12:00' });
		expect(readiness.pickup.window).toBeNull();
		expect(readiness.blockers).toEqual([{ error: 'no_window', kind: 'pickup', date: order.fromDate, time: '14:00' }]);
	});

	it('blocks only on the passed start date once the pick-up day is over', async () => {
		const order = await seedAcceptable();
		const { addDaysIso } = await import('../dates');
		const readiness = getAcceptReadiness(times(order, '14:00'), { date: addDaysIso(order.fromDate, 1), time: '12:00' });
		expect(readiness.blockers).toEqual([{ error: 'start_date_passed' }]);
	});

	it('blocks a time today that has already started', async () => {
		const order = await seedAcceptable();
		expect(getAcceptReadiness(times(order), { date: order.fromDate, time: '18:15' }).blockers).toEqual([]);
		expect(getAcceptReadiness(times(order), { date: order.fromDate, time: '18:30' }).blockers).toEqual([
			{ error: 'time_passed', kind: 'pickup', date: order.fromDate, time: '18:30' },
		]);
		expect(acceptOrder(order.orderId, { date: order.fromDate, time: '19:00' })).toEqual({
			ok: false,
			error: 'time_passed',
			kind: 'pickup',
			date: order.fromDate,
			time: '18:30',
		});
	});

	it('accepts by assigning the windows offering the times, stamping acceptedAt and moving to scheduled', async () => {
		const order = await seedAcceptable();
		expect(acceptOrder(order.orderId)).toEqual({ ok: true });
		const { db } = await import('../../db/client');
		const row = await db.query.orders.findFirst({ where: (t, { eq }) => eq(t.id, order.orderId) });
		expect(row).toMatchObject({ status: 'scheduled', pickupDayId: order.pickupWindow, returnDayId: order.returnWindow });
		expect(row?.acceptedAt).toBeInstanceOf(Date);
	});

	it('refuses when the window offering a time was deleted, leaving the order requested', async () => {
		const order = await seedAcceptable();
		const { db } = await import('../../db/client');
		const schema = await import('../../db/schema');
		const { inArray } = await import('drizzle-orm');
		await db.delete(schema.pickupDays).where(inArray(schema.pickupDays.id, [order.pickupWindow, order.overlappingWindow]));
		expect(acceptOrder(order.orderId)).toEqual({ ok: false, error: 'no_window', kind: 'pickup', date: order.fromDate, time: '18:30' });
		expect((await getOrderDetail(order.orderId))?.status).toBe('requested');
	});

	it('refuses an order whose pick-up date has passed', async () => {
		const { orderId } = await seedOrder({ itemId: ITEM_AVAILABLE_ID, fromDate: '2026-04-20', toDate: '2026-05-03' });
		expect(acceptOrder(orderId)).toEqual({ ok: false, error: 'start_date_passed' });
	});

	it('fails with not_pending_review for an order that is already accepted', async () => {
		const { orderId } = await seedOrder({ itemId: ITEM_AVAILABLE_ID, status: 'scheduled', acceptedAt: new Date() });
		expect(acceptOrder(orderId)).toEqual({ ok: false, error: 'not_pending_review' });
	});

	it('fails with not_pending_review for an order that is already rejected', async () => {
		const { orderId } = await seedOrder({ itemId: ITEM_AVAILABLE_ID, status: 'rejected', rejectedAt: new Date() });
		expect(acceptOrder(orderId)).toEqual({ ok: false, error: 'not_pending_review' });
	});
});

describe('rejectOrder', () => {
	it('fails with blank_reason for an empty reason', async () => {
		const { orderId } = await seedOrder({ itemId: ITEM_AVAILABLE_ID });
		expect(await rejectOrder(orderId, '   ')).toEqual({ ok: false, error: 'blank_reason' });
	});

	it('rejects a pending order with a reason', async () => {
		const { orderId } = await seedOrder({ itemId: ITEM_AVAILABLE_ID });
		expect(await rejectOrder(orderId, 'Out of season')).toEqual({ ok: true });
		const detail = await getOrderDetail(orderId);
		expect(detail?.status).toBe('rejected');
		expect(detail?.rejectedReason).toBe('Out of season');
	});

	it('fails with not_pending_review when already reviewed', async () => {
		const { orderId } = await seedOrder({ itemId: ITEM_AVAILABLE_ID, status: 'scheduled', acceptedAt: new Date() });
		expect(await rejectOrder(orderId, 'too late')).toEqual({ ok: false, error: 'not_pending_review' });
	});
});

describe('confirmRetrieval', () => {
	it('activates the order once every line matches its target', async () => {
		const { orderId, orderItemId } = await seedOrder({ itemId: ITEM_AVAILABLE_ID, requestedQuantity: 3, status: 'scheduled', acceptedAt: new Date() });
		const result = await confirmRetrieval(orderId, 'moderator-1', [{ orderItemId, quantity: 3 }]);
		expect(result).toEqual({ ok: true });
		const detail = await getOrderDetail(orderId);
		expect(detail?.status).toBe('active');
		expect(detail?.items[0].retrievedQuantity).toBe(3);
	});

	it('supports a reduced quantity for a flagged/adjusted line (per-item hand-out)', async () => {
		const { orderId, orderItemId } = await seedOrder({ itemId: ITEM_ARCHIVED_ID, requestedQuantity: 2, status: 'scheduled', acceptedAt: new Date() });
		const result = await confirmRetrieval(orderId, 'moderator-1', [{ orderItemId, quantity: 0 }]);
		expect(result).toEqual({ ok: true });
		const detail = await getOrderDetail(orderId);
		expect(detail?.status).toBe('active');
		expect(detail?.items[0].retrievedQuantity).toBe(0);
	});

	it('fails with not_acceptable when the order has not been accepted yet', async () => {
		const { orderId, orderItemId } = await seedOrder({ itemId: ITEM_AVAILABLE_ID });
		expect(await confirmRetrieval(orderId, 'moderator-1', [{ orderItemId, quantity: 1 }])).toEqual({ ok: false, error: 'not_acceptable' });
	});

	it('fails with quantity_exceeds_requested (defense-in-depth) when a submitted quantity exceeds requestedQuantity', async () => {
		const { orderId, orderItemId } = await seedOrder({ itemId: ITEM_AVAILABLE_ID, requestedQuantity: 1, status: 'scheduled', acceptedAt: new Date() });
		expect(await confirmRetrieval(orderId, 'moderator-1', [{ orderItemId, quantity: 2 }])).toEqual({
			ok: false,
			error: 'quantity_exceeds_requested',
		});
	});

	it('fails with moderator_not_found (defense-in-depth) instead of throwing when moderatorUserId has no matching users row', async () => {
		const { orderId, orderItemId } = await seedOrder({ itemId: ITEM_AVAILABLE_ID, requestedQuantity: 1, status: 'scheduled', acceptedAt: new Date() });
		expect(await confirmRetrieval(orderId, 'no-such-user', [{ orderItemId, quantity: 1 }])).toEqual({
			ok: false,
			error: 'moderator_not_found',
		});
	});
});

describe('markReturned', () => {
	it('marks an active order as returned', async () => {
		const { orderId } = await seedOrder({ itemId: ITEM_AVAILABLE_ID, status: 'active', acceptedAt: new Date() });
		expect(await markReturned(orderId, 'moderator-1')).toEqual({ ok: true });
		const detail = await getOrderDetail(orderId);
		expect(detail?.status).toBe('returned');
		expect(detail?.returnedByUserId).toBe('moderator-1');
	});

	it('fails with not_active for a requested order', async () => {
		const { orderId } = await seedOrder({ itemId: ITEM_AVAILABLE_ID });
		expect(await markReturned(orderId, 'moderator-1')).toEqual({ ok: false, error: 'not_active' });
	});

	it('fails with moderator_not_found (defense-in-depth) instead of throwing when moderatorUserId has no matching users row', async () => {
		const { orderId } = await seedOrder({ itemId: ITEM_AVAILABLE_ID, status: 'active', acceptedAt: new Date() });
		expect(await markReturned(orderId, 'no-such-user')).toEqual({ ok: false, error: 'moderator_not_found' });
	});
});

describe('getFollowingRentalWorries', () => {
	it('warns when a later order needs this order\'s item back on time', async () => {
		const { orderId } = await seedOrder({ itemId: ITEM_FOLLOWING_ID, fromDate: '2026-05-01', toDate: '2026-05-05' });

		const { db } = await import('../../db/client');
		const schema = await import('../../db/schema');
		const [followingOrder] = await db
			.insert(schema.orders)
			.values({ pickupTime: '18:00', returnTime: '19:00', orderCode: 'FOLLOW1', userId: 'member-1', fromDate: '2026-05-05', toDate: '2026-05-10' })
			.returning();
		await db.insert(schema.orderItems).values({ orderId: followingOrder.id, itemId: ITEM_FOLLOWING_ID, requestedQuantity: 1 });

		const warnings = await getFollowingRentalWorries(orderId);
		expect(warnings).toEqual([
			expect.objectContaining({ itemId: ITEM_FOLLOWING_ID, followingOrderCode: 'FOLLOW1', followingFromDate: '2026-05-05' }),
		]);
	});

	it('counts a later partially handed-out order by its retrieved quantity', async () => {
		// Stock 3: this order holds 2 through 2026-08-05; the following active
		// order requested 3 but only 1 was handed out — 2 + 1 fits, no warning.
		// Own item so the (overdue) active order from the getOrderDetail case
		// above can't spill into these dates.
		const { orderId } = await seedOrder({ itemId: ITEM_PARTIAL_FOLLOWING_ID, requestedQuantity: 2, fromDate: '2026-08-01', toDate: '2026-08-05' });
		await seedOrder({ itemId: ITEM_PARTIAL_FOLLOWING_ID, requestedQuantity: 3, retrievedQuantity: 1, status: 'active', acceptedAt: new Date(), fromDate: '2026-08-05', toDate: '2026-08-10' });
		expect(await getFollowingRentalWorries(orderId)).toEqual([]);
	});

	it('returns no warnings when no later order is affected', async () => {
		const { orderId } = await seedOrder({ itemId: ITEM_AVAILABLE_ID, fromDate: '2026-06-01', toDate: '2026-06-05' });
		expect(await getFollowingRentalWorries(orderId)).toEqual([]);
	});
});

describe('getAllOrderRows', () => {
	it("lists every member's orders, filtered by status when given", async () => {
		const { orderCode } = await seedOrder({ itemId: ITEM_AVAILABLE_ID, status: 'rejected', rejectedAt: new Date() });

		expect((await getAllOrderRows()).map((r) => r.orderCode)).toContain(orderCode);

		const rejected = await getAllOrderRows('rejected');
		expect(rejected.every((r) => r.status === 'rejected')).toBe(true);
		expect(rejected.find((r) => r.orderCode === orderCode)).toMatchObject({
			customerName: 'Member',
			items: [{ requestedQuantity: 1 }],
		});

		expect((await getAllOrderRows('returned')).map((r) => r.orderCode)).not.toContain(orderCode);
	});
});
