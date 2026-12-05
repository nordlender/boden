import { describe, it, expect, vi, beforeEach, beforeAll, afterAll } from 'vitest';

vi.mock('../../db/client', async () => {
	const { createTestDb } = await import('../../db/testDb');
	return { db: createTestDb() };
});

const { db } = await import('../../db/client');
const { orders, users } = await import('../../db/schema');
const { eq } = await import('drizzle-orm');
const { windowOffersSlot } = await import('../timeSlots');
const {
	isValidDateString,
	isValidTimeString,
	getUpcomingPickupWindows,
	getPickupWindowsForDate,
	getOrderTimes,
	listUpcomingPickupDays,
	createSingleDays,
	deleteSingleDay,
	deletePickupDayAsAdmin,
	listPickupAgenda,
	listRecurringRules,
	createRecurringRule,
	deleteRecurringRule,
	getWindowsOnDate,
	findWindowForSlot,
} = await import('../pickupDays');

// Dates that have at least one not-yet-ended window — what colours the calendar.
async function upcomingDates(date: string): Promise<string[]> {
	return Object.keys(await getUpcomingPickupWindows({ date, time: '00:00' }));
}

const MODERATOR_A = 'moderator-a';
const MODERATOR_B = 'moderator-b';
const ADMIN = 'admin-a';

beforeEach(async () => {
	await db.delete(orders);
	await db.delete((await import('../../db/schema')).pickupDays);
	await db.delete((await import('../../db/schema')).pickupRecurringRules);
	for (const id of [MODERATOR_A, MODERATOR_B, ADMIN]) {
		await db
			.insert(users)
			.values({ id, email: `${id}@example.com`, name: id })
			.onConflictDoNothing();
	}
});

describe('isValidDateString', () => {
	it('accepts YYYY-MM-DD and rejects everything else', () => {
		expect(isValidDateString('2026-09-06')).toBe(true);
		expect(isValidDateString('not-a-date')).toBe(false);
		expect(isValidDateString('2026-9-6')).toBe(false);
		expect(isValidDateString('')).toBe(false);
	});
});

describe('isValidTimeString', () => {
	it('accepts HH:MM 24h and rejects everything else', () => {
		expect(isValidTimeString('18:00')).toBe(true);
		expect(isValidTimeString('00:00')).toBe(true);
		expect(isValidTimeString('23:59')).toBe(true);
		expect(isValidTimeString('24:00')).toBe(false);
		expect(isValidTimeString('9:00')).toBe(false);
		expect(isValidTimeString('')).toBe(false);
	});
});

describe('single pickup days', () => {
	it('creating then listing round-trips, sorted ascending by date', async () => {
		await createSingleDays(MODERATOR_A, [
			{ date: '2026-09-20', startTime: '10:00', endTime: '12:00', where: 'At Vulkan' },
			{ date: '2026-09-10', startTime: '09:00', endTime: '10:00', where: null },
		]);
		const dates = await upcomingDates('2026-01-01');
		expect(dates).toEqual(['2026-09-10', '2026-09-20']);
	});

	it('silently drops a malformed date rather than throwing', async () => {
		await expect(createSingleDays(MODERATOR_A, [{ date: 'not-a-date', startTime: '09:00', endTime: '10:00', where: null }])).resolves.toBeUndefined();
		expect(await upcomingDates('2026-01-01')).toEqual([]);
	});

	it('re-submitting the exact same date and time for the same moderator does not duplicate', async () => {
		await createSingleDays(MODERATOR_A, [{ date: '2026-09-10', startTime: '10:00', endTime: '12:00', where: 'At Vulkan' }]);
		await createSingleDays(MODERATOR_A, [{ date: '2026-09-10', startTime: '10:00', endTime: '12:00', where: 'At Vulkan' }]);
		const rows = await listUpcomingPickupDays('2026-01-01');
		expect(rows).toHaveLength(1);
	});

	it('a moderator can offer more than one time window on the same date', async () => {
		await createSingleDays(MODERATOR_A, [
			{ date: '2026-09-10', startTime: '12:00', endTime: '14:00', where: 'At Vulkan' },
			{ date: '2026-09-10', startTime: '18:00', endTime: '20:00', where: 'At Vulkan' },
		]);
		const rows = await listUpcomingPickupDays('2026-01-01');
		expect(rows).toHaveLength(2);
		expect(rows.every((r) => r.date === '2026-09-10')).toBe(true);
		expect(rows.map((r) => r.startTime)).toEqual(['12:00', '18:00']);
	});

	it('two different moderators can each offer the same date', async () => {
		await createSingleDays(MODERATOR_A, [{ date: '2026-09-10', startTime: '09:00', endTime: '10:00', where: null }]);
		await createSingleDays(MODERATOR_B, [{ date: '2026-09-10', startTime: '09:00', endTime: '10:00', where: null }]);
		const rows = await listUpcomingPickupDays('2026-01-01');
		expect(rows).toHaveLength(2);
	});

	it('upcoming pickup windows excludes dates before the given floor', async () => {
		await createSingleDays(MODERATOR_A, [
			{ date: '2026-09-01', startTime: '09:00', endTime: '10:00', where: null },
			{ date: '2026-09-15', startTime: '09:00', endTime: '10:00', where: null },
		]);
		expect(await upcomingDates('2026-09-10')).toEqual(['2026-09-15']);
	});

	it('pickup windows carry time and place, are deduplicated, and sorted by start time', async () => {
		await createSingleDays(MODERATOR_A, [
			{ date: '2026-09-10', startTime: '18:00', endTime: '20:00', where: 'At Vulkan' },
			{ date: '2026-09-10', startTime: '12:00', endTime: '14:00', where: null },
			{ date: '2026-09-01', startTime: '09:00', endTime: '10:00', where: null },
		]);
		await createSingleDays(MODERATOR_B, [{ date: '2026-09-10', startTime: '18:00', endTime: '20:00', where: 'At Vulkan' }]);

		expect(await getUpcomingPickupWindows({ date: '2026-09-10', time: '00:00' })).toEqual({
			'2026-09-10': [
				{ startTime: '12:00', endTime: '14:00', where: null },
				{ startTime: '18:00', endTime: '20:00', where: 'At Vulkan' },
			],
		});
		// Exact-date lookup (for order pages) isn't floored to upcoming.
		expect(await getPickupWindowsForDate('2026-09-01')).toEqual([{ startTime: '09:00', endTime: '10:00', where: null }]);
		expect(await getPickupWindowsForDate('2026-09-02')).toEqual([]);
	});

	it('upcoming pickup windows drop today\'s windows with no slot left to choose', async () => {
		await createSingleDays(MODERATOR_A, [
			{ date: '2026-09-10', startTime: '12:00', endTime: '14:00', where: null },
			{ date: '2026-09-10', startTime: '18:00', endTime: '20:00', where: null },
			{ date: '2026-09-11', startTime: '09:00', endTime: '10:00', where: null },
		]);
		expect(await getUpcomingPickupWindows({ date: '2026-09-10', time: '14:00' })).toEqual({
			'2026-09-10': [{ startTime: '18:00', endTime: '20:00', where: null }],
			'2026-09-11': [{ startTime: '09:00', endTime: '10:00', where: null }],
		});
		// The 18:00-20:00 window's last slot (19:45) has started: it hasn't
		// ended, but nothing is left to pick, so today no longer colours.
		expect(Object.keys(await getUpcomingPickupWindows({ date: '2026-09-10', time: '19:50' }))).toEqual(['2026-09-11']);
		expect(Object.keys(await getUpcomingPickupWindows({ date: '2026-09-10', time: '19:44' }))).toEqual(['2026-09-10', '2026-09-11']);
	});

	it('a moderator can only delete their own single day', async () => {
		await createSingleDays(MODERATOR_A, [{ date: '2026-09-10', startTime: '09:00', endTime: '10:00', where: null }]);
		const [row] = await listUpcomingPickupDays('2026-01-01');

		expect(deleteSingleDay(row.id, MODERATOR_B)).toEqual({ ok: false, error: 'not_found' });
		expect(await listUpcomingPickupDays('2026-01-01')).toHaveLength(1);

		expect(deleteSingleDay(row.id, MODERATOR_A)).toEqual({ ok: true });
		expect(await listUpcomingPickupDays('2026-01-01')).toHaveLength(0);
	});
});

describe('pickup days registered on someone else\'s behalf', () => {
	it('stores the registrant only when it differs from the covering moderator', async () => {
		await createSingleDays(MODERATOR_A, [{ date: '2026-09-10', startTime: '09:00', endTime: '10:00', where: null }]);
		await createSingleDays(MODERATOR_B, [{ date: '2026-09-11', startTime: '09:00', endTime: '10:00', where: null }], MODERATOR_A);
		const [own, onBehalf] = await listUpcomingPickupDays('2026-01-01');
		expect(own).toMatchObject({ userId: MODERATOR_A, createdByUserId: null });
		expect(onBehalf).toMatchObject({ userId: MODERATOR_B, createdByUserId: MODERATOR_A });
	});

	it('lets both the covering moderator and the registrant delete it, nobody else', async () => {
		await createSingleDays(MODERATOR_B, [
			{ date: '2026-09-10', startTime: '09:00', endTime: '10:00', where: null },
			{ date: '2026-09-11', startTime: '09:00', endTime: '10:00', where: null },
		], MODERATOR_A);
		const [first, second] = await listUpcomingPickupDays('2026-01-01');
		expect(deleteSingleDay(first.id, ADMIN)).toEqual({ ok: false, error: 'not_found' });
		expect(deleteSingleDay(first.id, MODERATOR_A)).toEqual({ ok: true });
		expect(deleteSingleDay(second.id, MODERATOR_B)).toEqual({ ok: true });
		expect(await listUpcomingPickupDays('2026-01-01')).toHaveLength(0);
	});

	it('names the covering moderator and the registrant in the agenda', async () => {
		await createSingleDays(MODERATOR_B, [{ date: '2026-09-11', startTime: '09:00', endTime: '10:00', where: 'At Vulkan' }], MODERATOR_A);
		const [row] = await listPickupAgenda('2026-01-01');
		expect(row).toMatchObject({ userName: MODERATOR_B, createdByName: MODERATOR_A, where: 'At Vulkan' });
	});
});

describe('deletePickupDayAsAdmin', () => {
	it("deletes another moderator's single day and one date of a recurring rule", async () => {
		await createSingleDays(MODERATOR_A, [{ date: '2026-09-10', startTime: '09:00', endTime: '10:00', where: null }]);
		await createRecurringRule({ createdByUserId: ADMIN, weekday: 1, startTime: '18:00', endTime: '20:00', startDate: '2026-09-07', endDate: '2026-09-14' });
		const rows = await listUpcomingPickupDays('2026-01-01');
		const single = rows.find((row) => row.kind === 'single')!;
		const recurring = rows.find((row) => row.kind === 'recurring')!;

		expect(deletePickupDayAsAdmin(single.id)).toEqual({ ok: true });
		expect(deletePickupDayAsAdmin(recurring.id)).toEqual({ ok: true });
		expect(await listUpcomingPickupDays('2026-01-01')).toHaveLength(1);
		expect(await listRecurringRules()).toHaveLength(1);
		expect(deletePickupDayAsAdmin(single.id)).toEqual({ ok: false, error: 'not_found' });
	});
});

describe('recurring pickup days', () => {
	it('generates one pickup_days row per matching weekday in range, kind "recurring"', async () => {
		// 2026-09-07 is a Monday; the range covers exactly 3 Mondays (7, 14, 21).
		await createRecurringRule({
			createdByUserId: ADMIN,
			weekday: 1,
			startTime: '18:00',
			endTime: '20:00',
			startDate: '2026-09-07',
			endDate: '2026-09-25',
		});
		const rows = await listUpcomingPickupDays('2026-01-01');
		expect(rows.map((r) => r.date)).toEqual(['2026-09-07', '2026-09-14', '2026-09-21']);
		expect(rows.every((r) => r.kind === 'recurring')).toBe(true);
		expect(rows.every((r) => r.startTime === '18:00' && r.endTime === '20:00')).toBe(true);
	});

	it('a range with no matching weekday still creates the rule with zero generated days', async () => {
		const rule = await createRecurringRule({
			createdByUserId: ADMIN,
			weekday: 1, // Monday
			startTime: '18:00',
			endTime: '20:00',
			startDate: '2026-09-08', // Tuesday
			endDate: '2026-09-12', // Saturday, no Monday in between
		});
		expect(rule.id).toBeGreaterThan(0);
		expect(await listUpcomingPickupDays('2026-01-01')).toHaveLength(0);
		expect(await listRecurringRules()).toHaveLength(1);
	});

	it('deleting a rule cascades to its generated days', async () => {
		const rule = await createRecurringRule({
			createdByUserId: ADMIN,
			weekday: 1,
			startTime: '18:00',
			endTime: '20:00',
			startDate: '2026-09-07',
			endDate: '2026-09-21',
		});
		expect(await listUpcomingPickupDays('2026-01-01')).not.toHaveLength(0);

		expect(deleteRecurringRule(rule.id)).toEqual({ ok: true });
		expect(await listUpcomingPickupDays('2026-01-01')).toHaveLength(0);
		expect(await listRecurringRules()).toHaveLength(0);
	});

	it('deleting an unknown rule id returns false', async () => {
		expect(deleteRecurringRule(999999)).toEqual({ ok: false, error: 'not_found' });
	});
});

describe('single and recurring days union for the reservation calendar', () => {
	it('upcoming pickup windows includes both kinds, deduplicated', async () => {
		await createSingleDays(MODERATOR_A, [{ date: '2026-09-07', startTime: '09:00', endTime: '10:00', where: null }]);
		await createRecurringRule({
			createdByUserId: ADMIN,
			weekday: 1,
			startTime: '18:00',
			endTime: '20:00',
			startDate: '2026-09-07',
			endDate: '2026-09-07',
		});
		expect(await upcomingDates('2026-01-01')).toEqual(['2026-09-07']);
	});
});

describe('getWindowsOnDate / findWindowForSlot', () => {
	const DATE = '2026-09-10';

	async function offer(windows: [string, string, string?][], date = DATE, moderator = MODERATOR_A) {
		await createSingleDays(
			moderator,
			windows.map(([startTime, endTime, where]) => ({ date, startTime, endTime, where: where ?? null })),
		);
	}

	it('lists the windows on one date, earliest first', async () => {
		await offer([['18:00', '20:00'], ['12:00', '13:00']]);
		await offer([['09:00', '10:00']], '2026-09-11');
		expect(getWindowsOnDate(DATE).map((w) => `${w.startTime}-${w.endTime}`)).toEqual(['12:00-13:00', '18:00-20:00']);
	});

	it('finds the window offering a slot: its start and every 15 minutes before its end', async () => {
		await offer([['19:00', '20:00', 'Vulkan']]);
		for (const time of ['19:00', '19:15', '19:30', '19:45']) {
			expect(findWindowForSlot(DATE, time)).toMatchObject({ startTime: '19:00', where: 'Vulkan' });
		}
		// The end itself, an off-grid time and a time outside are no slot.
		for (const time of ['20:00', '19:10', '18:45']) {
			expect(findWindowForSlot(DATE, time)).toBeUndefined();
		}
		expect(findWindowForSlot('2026-09-11', '19:00')).toBeUndefined();
	});

	it('counts slots from an off-quarter window start', async () => {
		await offer([['18:10', '18:40']]);
		expect(findWindowForSlot(DATE, '18:25')).toBeDefined();
		expect(findWindowForSlot(DATE, '18:15')).toBeUndefined();
	});

	it('picks the earliest-starting window when overlapping windows offer the same slot', async () => {
		await offer([['18:30', '20:00', 'Later']], DATE, MODERATOR_B);
		await offer([['18:00', '19:00', 'Earlier']]);
		expect(findWindowForSlot(DATE, '18:30')?.where).toBe('Earlier');
	});

	it('lists same-start windows in the order findWindowForSlot picks from, so members see the place they get', async () => {
		// Created first, ends later: an end-time order would list Blindern first.
		await offer([['18:00', '20:00', 'Vulkan']]);
		await offer([['18:00', '19:00', 'Blindern']], DATE, MODERATOR_B);
		const listed = await getPickupWindowsForDate(DATE);
		expect(listed.find((w) => windowOffersSlot(w, '18:00'))?.where).toBe('Vulkan');
		expect(findWindowForSlot(DATE, '18:00')?.where).toBe('Vulkan');
	});
});

describe('getOrderTimes', () => {
	const order = { fromDate: '2026-09-10', toDate: '2026-09-12', pickupTime: '19:15', returnTime: '18:00' };

	it('takes the place from the window offering each time while the order is requested', async () => {
		await createSingleDays(MODERATOR_A, [
			{ date: '2026-09-10', startTime: '19:00', endTime: '20:00', where: 'Vulkan' },
			{ date: '2026-09-12', startTime: '18:00', endTime: '19:00', where: null },
		]);
		expect(getOrderTimes({ ...order, status: 'requested' })).toEqual({
			pickup: { date: '2026-09-10', time: '19:15', where: 'Vulkan' },
			return: { date: '2026-09-12', time: '18:00', where: null },
		});
	});

	it('takes the place from the confirmed windows once accepted', () => {
		const times = getOrderTimes({ ...order, status: 'scheduled', pickupDay: { where: 'Hall A' }, returnDay: { where: 'Hall B' } });
		expect(times.pickup?.where).toBe('Hall A');
		expect(times.return?.where).toBe('Hall B');
	});

	it('drops the pick-up once handed out, and both legs once done', () => {
		expect(getOrderTimes({ ...order, status: 'active', returnDay: null })).toMatchObject({ pickup: null, return: { time: '18:00' } });
		for (const status of ['returned', 'rejected', 'cancelled']) {
			expect(getOrderTimes({ ...order, status })).toEqual({ pickup: null, return: null });
		}
	});
});

describe('deleting windows assigned to orders (#369)', () => {
	// Only windows dated today or later block a delete, so pin "today" before
	// the September windows below.
	beforeAll(() => {
		vi.useFakeTimers({ toFake: ['Date'] });
		vi.setSystemTime(new Date('2026-09-01T12:00:00Z'));
	});
	afterAll(() => {
		vi.useRealTimers();
	});

	let orderSeq = 0;
	async function orderUsing(status: 'requested' | 'scheduled' | 'active' | 'returned' | 'rejected', days: { pickupDayId?: number; returnDayId?: number }) {
		orderSeq += 1;
		const [order] = await db
			.insert(orders)
			.values({ pickupTime: '18:00', returnTime: '19:00', orderCode: `${10 + orderSeq}AAM`, userId: MODERATOR_A, status, fromDate: '2026-09-07', toDate: '2026-09-14', ...days })
			.returning();
		return order;
	}

	it('refuses to delete a single day that is a scheduled order\'s pick-up or return window, listing the codes', async () => {
		await createSingleDays(MODERATOR_A, [{ date: '2026-09-07', startTime: '18:00', endTime: '20:00', where: null }]);
		const [day] = await listUpcomingPickupDays('2026-01-01');
		const pickupOrder = await orderUsing('scheduled', { pickupDayId: day.id });
		const returnOrder = await orderUsing('scheduled', { returnDayId: day.id });

		expect(deleteSingleDay(day.id, MODERATOR_A)).toEqual({ ok: false, error: 'assigned', orderCodes: [pickupOrder.orderCode, returnOrder.orderCode].sort() });
		expect(await listUpcomingPickupDays('2026-01-01')).toHaveLength(1);
	});

	it('refuses to delete an active order\'s return window, but not its past pick-up window', async () => {
		await createSingleDays(MODERATOR_A, [
			{ date: '2026-09-07', startTime: '18:00', endTime: '20:00', where: null },
			{ date: '2026-09-14', startTime: '18:00', endTime: '20:00', where: null },
		]);
		const [pickupDay, returnDay] = await listUpcomingPickupDays('2026-01-01');
		const active = await orderUsing('active', { pickupDayId: pickupDay.id, returnDayId: returnDay.id });

		expect(deleteSingleDay(returnDay.id, MODERATOR_A)).toEqual({ ok: false, error: 'assigned', orderCodes: [active.orderCode] });
		// Already picked up: its pick-up window is history, so it doesn't block.
		expect(deleteSingleDay(pickupDay.id, MODERATOR_A)).toEqual({ ok: true });
		const [row] = await db.select().from(orders).where(eq(orders.id, active.id));
		expect([row.pickupDayId, row.returnDayId]).toEqual([null, returnDay.id]);
	});

	it('still deletes a day referenced only by orders that are done with it, clearing their reference', async () => {
		await createSingleDays(MODERATOR_A, [{ date: '2026-09-07', startTime: '18:00', endTime: '20:00', where: null }]);
		const [day] = await listUpcomingPickupDays('2026-01-01');
		const returned = await orderUsing('returned', { pickupDayId: day.id, returnDayId: day.id });
		const rejected = await orderUsing('rejected', { pickupDayId: day.id });

		expect(deleteSingleDay(day.id, MODERATOR_A)).toEqual({ ok: true });
		expect(await listUpcomingPickupDays('2026-01-01')).toHaveLength(0);
		const rows = await db.select().from(orders);
		expect(rows.filter((o) => o.id === returned.id || o.id === rejected.id).map((o) => [o.pickupDayId, o.returnDayId])).toEqual([
			[null, null],
			[null, null],
		]);
	});

	it('refuses to delete a recurring rule while one of its generated days is assigned to a scheduled order', async () => {
		const rule = await createRecurringRule({ createdByUserId: ADMIN, weekday: 1, startTime: '18:00', endTime: '20:00', startDate: '2026-09-07', endDate: '2026-09-21' });
		const days = await listUpcomingPickupDays('2026-01-01');
		const order = await orderUsing('scheduled', { returnDayId: days[1].id });

		expect(deleteRecurringRule(rule.id)).toEqual({ ok: false, error: 'assigned', orderCodes: [order.orderCode] });
		expect(await listUpcomingPickupDays('2026-01-01')).toHaveLength(3);
		expect(await listRecurringRules()).toHaveLength(1);

		await db.update(orders).set({ status: 'returned' });
		expect(deleteRecurringRule(rule.id)).toEqual({ ok: true });
		expect(await listUpcomingPickupDays('2026-01-01')).toHaveLength(0);
	});

	it('lets a past window go even if its order was left scheduled (a no-show), clearing the reference', async () => {
		await createSingleDays(MODERATOR_A, [{ date: '2026-09-07', startTime: '18:00', endTime: '20:00', where: null }]);
		const [day] = await listUpcomingPickupDays('2026-01-01');
		const stale = await orderUsing('scheduled', { pickupDayId: day.id, returnDayId: day.id });

		vi.setSystemTime(new Date('2026-09-08T12:00:00Z'));
		try {
			expect(deleteSingleDay(day.id, MODERATOR_A)).toEqual({ ok: true });
		} finally {
			vi.setSystemTime(new Date('2026-09-01T12:00:00Z'));
		}
		const [row] = await db.select().from(orders).where(eq(orders.id, stale.id));
		expect([row.pickupDayId, row.returnDayId]).toEqual([null, null]);
	});
});
