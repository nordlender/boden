import { describe, it, expect, vi } from 'vitest';
import { clientIp, isUncountedRequest, listDailyPageViews, recordPageView, visitorHash } from '../pageViews';

const { testDb } = vi.hoisted(() => ({ testDb: { current: null as unknown } }));
vi.mock('../../db/client', async () => {
	const { createTestDb } = await import('../../db/testDb');
	testDb.current = createTestDb();
	return { db: testDb.current };
});

const ua = 'Mozilla/5.0 (X11; Linux x86_64) Firefox/140.0';

describe('recordPageView', () => {
	it('counts every view, and each visitor once a day', () => {
		recordPageView({ path: '/', ip: '10.0.0.1', userAgent: ua, day: '2026-12-01' });
		recordPageView({ path: '/', ip: '10.0.0.1', userAgent: ua, day: '2026-12-01' });
		recordPageView({ path: '/', ip: '10.0.0.2', userAgent: ua, day: '2026-12-01' });
		recordPageView({ path: '/', ip: '10.0.0.1', userAgent: ua, day: '2026-12-02' });
		expect(listDailyPageViews('/', '2026-12-01', '2026-12-31')).toEqual([
			{ day: '2026-12-01', views: 3, visitors: 2 },
			{ day: '2026-12-02', views: 1, visitors: 1 },
		]);
	});

	it("deletes earlier days' visitor hashes on a new day", async () => {
		const { pageViewVisitors } = await import('../../db/schema');
		const db = testDb.current as typeof import('../../db/client').db;
		recordPageView({ path: '/', ip: '10.0.0.9', userAgent: ua, day: '2026-12-03' });
		const days = db.select({ day: pageViewVisitors.day }).from(pageViewVisitors).all().map((r) => r.day);
		expect(new Set(days)).toEqual(new Set(['2026-12-03']));
	});
});

describe('visitorHash', () => {
	it('is stable within a day and unlinkable across days', () => {
		expect(visitorHash('2026-12-04', '/', '10.0.0.1', ua)).toBe(visitorHash('2026-12-04', '/', '10.0.0.1', ua));
		const today = visitorHash('2026-12-05', '/', '10.0.0.1', ua);
		expect(today).not.toBe(visitorHash('2026-12-04', '/', '10.0.0.1', ua));
		expect(today).toMatch(/^[0-9a-f]{64}$/);
	});
});

describe('request filtering', () => {
	const headers = (init: Record<string, string>) => new Headers(init);

	it('skips bots, prefetches and requests without a user agent', () => {
		expect(isUncountedRequest(headers({ 'user-agent': ua }))).toBe(false);
		expect(isUncountedRequest(headers({ 'user-agent': 'Googlebot/2.1' }))).toBe(true);
		expect(isUncountedRequest(headers({}))).toBe(true);
		expect(isUncountedRequest(headers({ 'user-agent': ua, 'sec-purpose': 'prefetch' }))).toBe(true);
	});

	it('takes the first forwarded hop, else the socket address', () => {
		expect(clientIp(headers({ 'x-forwarded-for': '203.0.113.5, 10.0.0.1' }), '127.0.0.1')).toBe('203.0.113.5');
		expect(clientIp(headers({}), '127.0.0.1')).toBe('127.0.0.1');
	});
});
