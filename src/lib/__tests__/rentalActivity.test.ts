import { describe, it, expect, vi } from 'vitest';
import { countActivity, getRentalActivity, isoWeekNumber, monthRange, weekRange } from '../rentalActivity';

// Orders with their four event timestamps set directly (the lifecycle
// functions are tested elsewhere). Today is Wednesday 2026-12-02 in every
// test below; its week is Mon 30 Nov .. Sun 6 Dec, its month December.
vi.mock('../../db/client', async () => {
	const { createTestDb } = await import('../../db/testDb');
	const schema = await import('../../db/schema');
	const db = createTestDb();
	await db.insert(schema.users).values({ id: 'm', name: 'Member', email: 'm@example.com' });
	const at = (iso: string) => new Date(iso);
	await db.insert(schema.orders).values([
		// Requested and accepted this week.
		{ orderCode: 'A', userId: 'm', fromDate: '2026-12-05', toDate: '2026-12-06', status: 'scheduled', createdAt: at('2026-11-30T08:00:00Z'), acceptedAt: at('2026-12-01T08:00:00Z') },
		// Requested last month, handed out and returned this month (not this week).
		{ orderCode: 'B', userId: 'm', fromDate: '2026-11-28', toDate: '2026-11-29', status: 'returned', createdAt: at('2026-11-20T08:00:00Z'), acceptedAt: at('2026-11-21T08:00:00Z'), activatedAt: at('2026-11-28T08:00:00Z'), returnedAt: at('2026-12-01T08:00:00Z') },
		// Requested 23:30 UTC on Sunday 29 Nov = 00:30 Monday 30 Nov in Oslo: this week.
		{ orderCode: 'C', userId: 'm', fromDate: '2026-12-10', toDate: '2026-12-11', status: 'rejected', createdAt: at('2026-11-29T23:30:00Z') },
		// Long ago: outside both periods.
		{ orderCode: 'D', userId: 'm', fromDate: '2026-01-10', toDate: '2026-01-11', status: 'returned', createdAt: at('2026-01-01T08:00:00Z'), acceptedAt: at('2026-01-02T08:00:00Z'), activatedAt: at('2026-01-10T08:00:00Z'), returnedAt: at('2026-01-11T08:00:00Z') },
	]);
	return { db };
});

describe('period ranges', () => {
	it('runs the week Monday to Sunday', () => {
		expect(weekRange('2026-12-02')).toEqual({ from: '2026-11-30', to: '2026-12-06' });
		expect(weekRange('2026-11-30')).toEqual({ from: '2026-11-30', to: '2026-12-06' });
		expect(weekRange('2026-12-06')).toEqual({ from: '2026-11-30', to: '2026-12-06' });
	});

	it('covers the whole calendar month, leap February included', () => {
		expect(monthRange('2026-12-02')).toEqual({ from: '2026-12-01', to: '2026-12-31' });
		expect(monthRange('2028-02-10')).toEqual({ from: '2028-02-01', to: '2028-02-29' });
	});

	it('numbers weeks the ISO way', () => {
		expect(isoWeekNumber('2026-12-02')).toBe(49);
		expect(isoWeekNumber('2026-01-01')).toBe(1);
		expect(isoWeekNumber('2027-01-01')).toBe(53);
	});
});

describe('countActivity', () => {
	it('counts each event by its own date, so one order can count several times', () => {
		const rows = [{ createdAt: new Date('2026-12-01T10:00:00Z'), acceptedAt: new Date('2026-12-01T12:00:00Z'), activatedAt: null, returnedAt: null }];
		expect(countActivity(rows, { from: '2026-12-01', to: '2026-12-01' })).toEqual({ requested: 1, scheduled: 1, active: 0, returned: 0 });
	});
});

describe('getRentalActivity', () => {
	it('splits the week and month by event, on Oslo dates', async () => {
		const { week, month } = await getRentalActivity('2026-12-02');
		expect(week).toMatchObject({ shortLabel: 'Week 49', from: '2026-11-30', to: '2026-12-06', counts: { requested: 2, scheduled: 1, active: 0, returned: 1 }, total: 4 });
		expect(month).toMatchObject({ shortLabel: 'December', from: '2026-12-01', to: '2026-12-31', counts: { requested: 0, scheduled: 1, active: 0, returned: 1 }, total: 2 });
	});
});
