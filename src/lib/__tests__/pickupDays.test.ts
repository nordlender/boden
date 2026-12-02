import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../db/client', async () => {
	const { createTestDb } = await import('../../db/testDb');
	return { db: createTestDb() };
});

const { db } = await import('../../db/client');
const { users } = await import('../../db/schema');
const {
	isValidDateString,
	isValidTimeString,
	getUpcomingPickupWindows,
	getPickupWindowsForDate,
	getOrderPickupWindows,
	listUpcomingPickupDays,
	createSingleDays,
	deleteSingleDay,
	listRecurringRules,
	createRecurringRule,
	deleteRecurringRule,
} = await import('../pickupDays');

// Dates that have at least one not-yet-ended window — what colours the calendar.
async function upcomingDates(date: string): Promise<string[]> {
	return Object.keys(await getUpcomingPickupWindows({ date, time: '00:00' }));
}

const MODERATOR_A = 'moderator-a';
const MODERATOR_B = 'moderator-b';
const ADMIN = 'admin-a';

beforeEach(async () => {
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
		// Order pages: the order's pick-up date windows until #367 adds pickupDayId.
		expect(await getOrderPickupWindows({ fromDate: '2026-09-01', status: 'scheduled' })).toEqual([{ startTime: '09:00', endTime: '10:00', where: null }]);
		// Not shown once the pick-up is no longer ahead.
		for (const status of ['active', 'returned', 'rejected']) {
			expect(await getOrderPickupWindows({ fromDate: '2026-09-01', status })).toBeUndefined();
		}
	});

	it('upcoming pickup windows drop today\'s windows that have already ended', async () => {
		await createSingleDays(MODERATOR_A, [
			{ date: '2026-09-10', startTime: '12:00', endTime: '14:00', where: null },
			{ date: '2026-09-10', startTime: '18:00', endTime: '20:00', where: null },
			{ date: '2026-09-11', startTime: '09:00', endTime: '10:00', where: null },
		]);
		expect(await getUpcomingPickupWindows({ date: '2026-09-10', time: '14:00' })).toEqual({
			'2026-09-10': [{ startTime: '18:00', endTime: '20:00', where: null }],
			'2026-09-11': [{ startTime: '09:00', endTime: '10:00', where: null }],
		});
		// Once the last window of today has ended, today no longer colours.
		expect(Object.keys(await getUpcomingPickupWindows({ date: '2026-09-10', time: '20:00' }))).toEqual(['2026-09-11']);
	});

	it('a moderator can only delete their own single day', async () => {
		await createSingleDays(MODERATOR_A, [{ date: '2026-09-10', startTime: '09:00', endTime: '10:00', where: null }]);
		const [row] = await listUpcomingPickupDays('2026-01-01');

		expect(await deleteSingleDay(row.id, MODERATOR_B)).toBe(false);
		expect(await listUpcomingPickupDays('2026-01-01')).toHaveLength(1);

		expect(await deleteSingleDay(row.id, MODERATOR_A)).toBe(true);
		expect(await listUpcomingPickupDays('2026-01-01')).toHaveLength(0);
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

		expect(await deleteRecurringRule(rule.id)).toBe(true);
		expect(await listUpcomingPickupDays('2026-01-01')).toHaveLength(0);
		expect(await listRecurringRules()).toHaveLength(0);
	});

	it('deleting an unknown rule id returns false', async () => {
		expect(await deleteRecurringRule(999999)).toBe(false);
	});
});

// #390: the API routes already validate, but the DB is the last line of
// defence — a window past midnight would be hidden all day by
// getUpcomingPickupWindows (it drops a window once now > endTime).
describe('overnight windows are rejected by the db', () => {
	it.each([
		['22:00', '00:00'],
		['18:00', '18:00'],
	])('a single day %s-%s violates pickup_days_time_range_valid', async (startTime, endTime) => {
		await expect(
			createSingleDays(MODERATOR_A, [{ date: '2026-09-10', startTime, endTime, where: 'At Vulkan' }]),
		).rejects.toThrow(/pickup_days_time_range_valid/);
		expect(await listUpcomingPickupDays('2026-01-01')).toHaveLength(0);
	});

	it('a recurring rule 22:00-01:00 violates pickup_recurring_rules_time_range_valid', async () => {
		await expect(
			createRecurringRule({
				createdByUserId: ADMIN,
				weekday: 1,
				startTime: '22:00',
				endTime: '01:00',
				startDate: '2026-09-07',
				endDate: '2026-09-21',
			}),
		).rejects.toThrow(/pickup_recurring_rules_time_range_valid/);
		expect(await listRecurringRules()).toHaveLength(0);
		expect(await listUpcomingPickupDays('2026-01-01')).toHaveLength(0);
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
