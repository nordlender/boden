import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { APIContext } from 'astro';

const { createRecurringRule } = vi.hoisted(() => ({ createRecurringRule: vi.fn() }));
vi.mock('../../../../lib/pickupDays', async (importOriginal) => ({
	...(await importOriginal<typeof import('../../../../lib/pickupDays')>()),
	createRecurringRule,
}));
vi.mock('../../../../db/client', () => ({ db: {} }));

const { POST } = await import('../pickup-days/recurring/index');

function makeContext(body: unknown): APIContext {
	return {
		request: new Request('http://localhost/api/admin/pickup-days/recurring', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(body),
		}),
		locals: { user: { id: 'admin-a', role: 'admin' } },
	} as unknown as APIContext;
}

const rule = (startTime: string, endTime: string) => ({
	weekday: 1,
	startTime,
	endTime,
	startDate: '2026-09-07',
	endDate: '2026-09-21',
});

beforeEach(() => {
	createRecurringRule.mockReset();
	createRecurringRule.mockResolvedValue({ id: 1 });
});

describe('POST /api/admin/pickup-days/recurring', () => {
	it('creates a same-day rule', async () => {
		const response = await POST(makeContext(rule('18:00', '20:00')));
		expect(response.status).toBe(200);
		expect(createRecurringRule).toHaveBeenCalledWith({ createdByUserId: 'admin-a', ...rule('18:00', '20:00') });
	});

	it.each([
		['22:00', '00:00'],
		['18:00', '18:00'],
	])('rejects a %s-%s rule with 400 invalid_rule and creates nothing (#390)', async (startTime, endTime) => {
		const response = await POST(makeContext(rule(startTime, endTime)));
		expect(response.status).toBe(400);
		expect(await response.json()).toEqual({ error: 'invalid_rule' });
		expect(createRecurringRule).not.toHaveBeenCalled();
	});
});
