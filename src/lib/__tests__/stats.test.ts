import { describe, it, expect, vi } from 'vitest';
import {
	addMonthsIso,
	bucketPageViews,
	bucketSignUps,
	buildBuckets,
	countActiveUsers,
	orderFlow,
	overlapDays,
	parseStatsRange,
	rankItems,
	topItems,
	topPairs,
	usersToCheck,
	type RentalLine,
	type UserActivityRow,
} from '../stats';

// Only the pure functions are tested here; the loaders are thin selects.
vi.mock('../../db/client', () => ({ db: {} }));

const TODAY = '2026-12-05';

describe('addMonthsIso', () => {
	it('clamps to the last day of a shorter month', () => {
		expect(addMonthsIso('2026-03-31', -1)).toBe('2026-02-28');
		expect(addMonthsIso('2026-12-05', -12)).toBe('2025-12-05');
		expect(addMonthsIso('2026-01-15', -1)).toBe('2025-12-15');
	});
});

describe('parseStatsRange', () => {
	const parse = (query: string) => parseStatsRange(new URLSearchParams(query), TODAY);

	it('defaults to the last 12 whole months by month', () => {
		expect(parse('')).toEqual({ from: '2026-01-01', to: TODAY, group: 'month', preset: '12m' });
	});

	it('reads a preset with its own grouping, and lets ?group override it', () => {
		expect(parse('range=30d')).toEqual({ from: '2026-11-06', to: TODAY, group: 'week', preset: '30d' });
		expect(parse('range=ytd&group=year')).toMatchObject({ from: '2026-01-01', group: 'year', preset: 'ytd' });
	});

	it('takes a custom range, swapping reversed bounds and picking a grouping by length', () => {
		expect(parse('from=2026-12-01&to=2026-10-01')).toEqual({ from: '2026-10-01', to: '2026-12-01', group: 'week', preset: null });
		expect(parse('from=2024-01-01&to=2026-12-01')).toMatchObject({ group: 'month' });
		expect(parse('from=2026-10-01&to=2026-12-01&group=month')).toMatchObject({ group: 'month' });
	});

	it('falls back to the default for junk', () => {
		expect(parse('from=yesterday&to=2026-12-01&range=nope&group=decade')).toMatchObject({ preset: '12m', group: 'month' });
	});
});

describe('buildBuckets', () => {
	it('clips the first and last week to the range', () => {
		const weeks = buildBuckets({ from: '2026-11-04', to: '2026-11-18', group: 'week' });
		expect(weeks.map((w) => [w.key, w.from, w.to, w.label])).toEqual([
			['2026-11-02', '2026-11-04', '2026-11-08', 'W45'],
			['2026-11-09', '2026-11-09', '2026-11-15', 'W46'],
			['2026-11-16', '2026-11-16', '2026-11-18', 'W47'],
		]);
		expect(weeks[0].title).toBe('Week 45, 2 Nov – 8 Nov');
	});

	it('marks January with its year when the range spans years', () => {
		const months = buildBuckets({ from: '2025-12-10', to: '2026-02-03', group: 'month' });
		expect(months.map((m) => [m.label, m.from, m.to])).toEqual([
			['Dec', '2025-12-10', '2025-12-31'],
			['Jan 26', '2026-01-01', '2026-01-31'],
			['Feb', '2026-02-01', '2026-02-03'],
		]);
	});

	it('groups by year', () => {
		expect(buildBuckets({ from: '2025-06-01', to: '2026-12-05', group: 'year' }).map((y) => y.title)).toEqual(['2025', '2026']);
	});
});

const line = (orderId: number, itemId: number, fromDate: string, toDate: string, quantity = 1): RentalLine => ({
	orderId,
	itemId,
	itemName: `Item ${itemId}`,
	fromDate,
	toDate,
	quantity,
});

describe('item rankings', () => {
	const range = { from: '2026-11-01', to: '2026-11-30' };
	const lines = [
		line(1, 1, '2026-11-10', '2026-11-12', 2), // 3 days × 2 = 6
		line(2, 1, '2026-10-30', '2026-11-02'), // clipped to 1–2 Nov = 2
		line(1, 2, '2026-11-10', '2026-11-12'), // 3
		line(3, 2, '2026-11-20', '2026-11-20'), // 1
		line(4, 3, '2026-11-01', '2026-11-30'), // 30
		line(5, 4, '2026-11-05', '2026-11-06', 0), // handed out none: ignored
		line(6, 5, '2026-12-01', '2026-12-02'), // outside: ignored
	];

	it('counts overlap days inclusively', () => {
		expect(overlapDays('2026-10-30', '2026-11-02', range)).toBe(2);
		expect(overlapDays('2026-12-01', '2026-12-02', range)).toBe(0);
	});

	it('ranks by days and by orders', () => {
		const ranks = rankItems(lines, range);
		expect(topItems(ranks, 'days').map((r) => [r.itemId, r.days, r.orders])).toEqual([
			[3, 30, 1],
			[1, 8, 2],
			[2, 4, 2],
		]);
		expect(topItems(ranks, 'orders').map((r) => r.itemId)).toEqual([1, 2, 3]);
	});

	it('pairs items that shared an order at least twice', () => {
		const pairLines = [
			line(1, 1, '2026-11-10', '2026-11-12'),
			line(1, 2, '2026-11-10', '2026-11-12'),
			line(1, 3, '2026-11-10', '2026-11-12'),
			line(2, 2, '2026-11-14', '2026-11-15'),
			line(2, 1, '2026-11-14', '2026-11-15'),
			line(3, 1, '2026-11-20', '2026-11-21'),
			line(3, 3, '2026-11-20', '2026-11-21', 0),
		];
		expect(topPairs(pairLines, range).map((p) => [p.a.id, p.b.id, p.orders])).toEqual([[1, 2, 2]]);
	});
});

describe('orderFlow', () => {
	it('counts each step in the Oslo week it happened', () => {
		const buckets = buildBuckets({ from: '2026-11-23', to: '2026-12-06', group: 'week' });
		const flow = orderFlow(
			[
				// 23:30 UTC Sunday 29 Nov is Monday 30 Nov in Oslo: second week.
				{ createdAt: new Date('2026-11-29T23:30:00Z'), rejectedAt: new Date('2026-12-01T10:00:00Z'), acceptedAt: null, activatedAt: null, returnedAt: null },
				{
					createdAt: new Date('2026-11-24T10:00:00Z'),
					rejectedAt: null,
					acceptedAt: new Date('2026-11-25T10:00:00Z'),
					activatedAt: new Date('2026-12-02T10:00:00Z'),
					returnedAt: new Date('2026-12-20T10:00:00Z'), // after the range
				},
			],
			buckets,
			'week',
		);
		expect(flow.rows.map((r) => r.counts)).toEqual([
			{ requested: 1, rejected: 0, scheduled: 1, active: 0, returned: 0 },
			{ requested: 1, rejected: 1, scheduled: 0, active: 1, returned: 0 },
		]);
		expect(flow.totals).toEqual({ requested: 2, rejected: 1, scheduled: 1, active: 1, returned: 0 });
	});
});

describe('page views and sign-ups', () => {
	const buckets = buildBuckets({ from: '2026-11-01', to: '2026-12-05', group: 'month' });

	it('sums daily views and visitors into buckets', () => {
		const rows = bucketPageViews(
			[
				{ day: '2026-11-03', views: 5, visitors: 3 },
				{ day: '2026-11-04', views: 2, visitors: 2 },
				{ day: '2026-12-01', views: 1, visitors: 1 },
			],
			buckets,
			'month',
		);
		expect(rows.map((r) => [r.bucket.key, r.views, r.visits])).toEqual([
			['2026-11', 7, 5],
			['2026-12', 1, 1],
		]);
	});

	it('counts sign-ups inside the range only', () => {
		const at = (iso: string) => new Date(iso);
		expect(bucketSignUps([at('2026-10-31T10:00:00Z'), at('2026-11-15T10:00:00Z'), at('2026-12-04T10:00:00Z'), at('2026-12-09T10:00:00Z')], buckets, 'month')).toEqual([1, 1]);
	});
});

describe('usersToCheck', () => {
	const at = (iso: string) => new Date(`${iso}T12:00:00Z`);
	const user = (id: string, overrides: Partial<UserActivityRow>): UserActivityRow => ({
		id,
		name: id,
		email: `${id}@example.com`,
		createdAt: at('2024-01-01'),
		lastSignInAt: at('2026-11-01'),
		orderCount: 1,
		lastOrderAt: at('2026-11-01'),
		openOrders: 0,
		...overrides,
	});

	const rows = [
		user('active', {}),
		user('new-no-orders', { createdAt: at('2026-07-01'), orderCount: 0, lastOrderAt: null }),
		user('old-no-orders', { createdAt: at('2026-06-05'), orderCount: 0, lastOrderAt: null }),
		user('dormant', { lastSignInAt: at('2025-10-01'), lastOrderAt: at('2025-09-01') }),
		user('dormant-but-ordered', { lastSignInAt: at('2025-10-01'), lastOrderAt: at('2026-02-01') }),
		user('never-signed-in-recorded', { lastSignInAt: null, createdAt: at('2025-11-01'), lastOrderAt: at('2025-11-02') }),
		user('open-order', { lastSignInAt: at('2024-01-01'), lastOrderAt: at('2024-01-01'), openOrders: 1 }),
	];

	it('flags the 6-month no-order and the 12-month inactive members, oldest first', () => {
		expect(usersToCheck(rows, TODAY).map((u) => [u.id, u.reasons])).toEqual([
			['dormant', ['inactive']],
			['never-signed-in-recorded', ['inactive']],
			['old-no-orders', ['never_ordered']],
		]);
	});

	it('counts members active in the last 12 months', () => {
		expect(countActiveUsers(rows, TODAY)).toBe(4);
	});
});
