import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { APIContext } from 'astro';

const { createSingleDays } = vi.hoisted(() => ({ createSingleDays: vi.fn() }));
vi.mock('../../../../lib/pickupDays', async (importOriginal) => ({
	...(await importOriginal<typeof import('../../../../lib/pickupDays')>()),
	createSingleDays,
}));
vi.mock('../../../../db/client', () => ({ db: {} }));

const { POST } = await import('../pickup-days/index');

function makeContext(body: unknown): APIContext {
	return {
		request: new Request('http://localhost/api/moderator/pickup-days', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(body),
		}),
		locals: { user: { id: 'moderator-a', role: 'moderator' } },
	} as unknown as APIContext;
}

const day = (startTime: string, endTime: string) => ({ date: '2026-09-10', startTime, endTime, where: 'At Vulkan' });

beforeEach(() => createSingleDays.mockReset());

describe('POST /api/moderator/pickup-days', () => {
	it('creates a same-day window', async () => {
		const response = await POST(makeContext({ days: [day('18:00', '20:00')] }));
		expect(response.status).toBe(200);
		expect(createSingleDays).toHaveBeenCalledWith('moderator-a', [day('18:00', '20:00')]);
	});

	it.each([
		['22:00', '00:00'],
		['18:00', '18:00'],
	])('rejects a %s-%s window with 400 invalid_days and creates nothing (#390)', async (startTime, endTime) => {
		const response = await POST(makeContext({ days: [day('18:00', '20:00'), day(startTime, endTime)] }));
		expect(response.status).toBe(400);
		expect(await response.json()).toEqual({ error: 'invalid_days' });
		expect(createSingleDays).not.toHaveBeenCalled();
	});
});
