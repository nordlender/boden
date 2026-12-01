import { describe, it, expect } from 'vitest';
import { isSecondClickAllowed } from '../returnDays';

const PICKUP_DAYS = new Set(['2026-09-07', '2026-09-14', '2026-09-21', '2026-09-28']);

describe('isSecondClickAllowed', () => {
	it('allows a later date only if it is a pick-up day within the max', () => {
		expect(isSecondClickAllowed('2026-09-14', '2026-09-07', PICKUP_DAYS, 14)).toBe(true);
		expect(isSecondClickAllowed('2026-09-13', '2026-09-07', PICKUP_DAYS, 14)).toBe(false);
		expect(isSecondClickAllowed('2026-09-21', '2026-09-07', PICKUP_DAYS, 14)).toBe(false);
	});

	it('requires both ends to be pick-up days', () => {
		expect(isSecondClickAllowed('2026-09-14', '2026-09-08', PICKUP_DAYS, 14)).toBe(false);
		expect(isSecondClickAllowed('2026-09-08', '2026-09-14', PICKUP_DAYS, 14)).toBe(false);
	});

	it('allows the same day only if it is a pick-up day', () => {
		expect(isSecondClickAllowed('2026-09-07', '2026-09-07', PICKUP_DAYS, 14)).toBe(true);
		expect(isSecondClickAllowed('2026-09-08', '2026-09-08', PICKUP_DAYS, 14)).toBe(false);
	});

	it('allows an earlier pick-up day (the first click becomes the return day) within the max', () => {
		expect(isSecondClickAllowed('2026-09-07', '2026-09-14', PICKUP_DAYS, 14)).toBe(true);
		expect(isSecondClickAllowed('2026-09-07', '2026-09-28', PICKUP_DAYS, 14)).toBe(false);
	});
});
