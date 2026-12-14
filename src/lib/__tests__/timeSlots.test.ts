import { describe, it, expect } from 'vitest';
import {
	hasOpenSlot,
	hasSlotPassed,
	openSlotsInWindow,
	orderSlotErrorMessage,
	parseSlot,
	slotsForWindows,
	slotsInWindow,
	validateOrderSlots,
	windowOffersSlot,
	type OrderSlotError,
} from '../timeSlots';

const window = (startTime: string, endTime: string) => ({ startTime, endTime });

describe('slotsInWindow', () => {
	it('offers every 15 minutes from the start, the end itself not included', () => {
		expect(slotsInWindow(window('19:00', '20:00'))).toEqual(['19:00', '19:15', '19:30', '19:45']);
	});

	it('keeps a last slot shorter than 15 minutes, and counts from an off-quarter start', () => {
		expect(slotsInWindow(window('18:00', '18:20'))).toEqual(['18:00', '18:15']);
		expect(slotsInWindow(window('18:10', '18:40'))).toEqual(['18:10', '18:25']);
	});

	it('offers nothing for an empty, reversed or malformed window', () => {
		expect(slotsInWindow(window('19:00', '19:00'))).toEqual([]);
		expect(slotsInWindow(window('20:00', '19:00'))).toEqual([]);
		expect(slotsInWindow(window('7pm', '20:00'))).toEqual([]);
	});

	it('crosses the hour and runs up to midnight', () => {
		expect(slotsInWindow(window('23:30', '23:59'))).toEqual(['23:30', '23:45']);
	});
});

describe('slotsForWindows / windowOffersSlot', () => {
	it('merges overlapping windows into one sorted list without duplicates', () => {
		expect(slotsForWindows([window('18:30', '19:00'), window('18:00', '18:45')])).toEqual(['18:00', '18:15', '18:30', '18:45']);
	});

	it('only accepts the window\'s own slots', () => {
		expect(windowOffersSlot(window('19:00', '20:00'), '19:45')).toBe(true);
		expect(windowOffersSlot(window('19:00', '20:00'), '20:00')).toBe(false);
		expect(windowOffersSlot(window('19:00', '20:00'), '19:20')).toBe(false);
	});
});

describe('hasSlotPassed', () => {
	const now = { date: '2026-09-10', time: '19:15' };

	it('treats a started slot today, and any earlier day, as passed', () => {
		expect(hasSlotPassed('2026-09-10', '19:15', now)).toBe(true);
		expect(hasSlotPassed('2026-09-10', '19:00', now)).toBe(true);
		expect(hasSlotPassed('2026-09-09', '23:45', now)).toBe(true);
	});

	it('keeps a later slot today and any later day', () => {
		expect(hasSlotPassed('2026-09-10', '19:30', now)).toBe(false);
		expect(hasSlotPassed('2026-09-11', '08:00', now)).toBe(false);
	});
});

describe('openSlotsInWindow / hasOpenSlot', () => {
	const hour = window('19:00', '20:00');

	it('keeps only the slots that have not started yet', () => {
		expect(openSlotsInWindow(hour, '2026-09-10', { date: '2026-09-10', time: '19:15' })).toEqual(['19:30', '19:45']);
		expect(openSlotsInWindow(hour, '2026-09-11', { date: '2026-09-10', time: '19:15' })).toEqual(['19:00', '19:15', '19:30', '19:45']);
	});

	it('has no open slot once the last slot has started, even before the window ends', () => {
		expect(hasOpenSlot(hour, '2026-09-10', { date: '2026-09-10', time: '19:44' })).toBe(true);
		expect(hasOpenSlot(hour, '2026-09-10', { date: '2026-09-10', time: '19:50' })).toBe(false);
		expect(hasOpenSlot(window('18:10', '18:20'), '2026-09-10', { date: '2026-09-10', time: '18:15' })).toBe(false);
	});
});

describe('validateOrderSlots', () => {
	const now = { date: '2026-09-01', time: '12:00' };
	const dates = { fromDate: '2026-09-10', toDate: '2026-09-12' };
	const windows = { pickup: [window('19:00', '20:00')], return: [window('18:00', '19:00')] };

	it('accepts a slot of each day\'s windows', () => {
		expect(validateOrderSlots({ pickup: '19:45', return: '18:00' }, dates, windows, now)).toEqual({ ok: true, slots: { pickup: '19:45', return: '18:00' } });
	});

	it('requires both times', () => {
		expect(validateOrderSlots({ pickup: null, return: '18:00' }, dates, windows, now)).toEqual({ ok: false, detail: { kind: 'pickup', error: 'missing' } });
		expect(validateOrderSlots({ pickup: '19:00' }, dates, windows, now)).toEqual({ ok: false, detail: { kind: 'return', error: 'missing' } });
	});

	it('rejects a time no window on that day offers, or a day without windows', () => {
		expect(validateOrderSlots({ pickup: '20:00', return: '18:00' }, dates, windows, now)).toMatchObject({ detail: { kind: 'pickup', error: 'not_offered' } });
		expect(validateOrderSlots({ pickup: '19:00', return: '18:00' }, dates, { ...windows, return: [] }, now)).toMatchObject({
			detail: { kind: 'return', error: 'not_offered' },
		});
	});

	it('rejects a time today that has already started', () => {
		const today = { fromDate: '2026-09-01', toDate: '2026-09-03' };
		const todayWindows = { pickup: [window('11:00', '13:00')], return: windows.return };
		expect(validateOrderSlots({ pickup: '12:00', return: '18:00' }, today, todayWindows, now)).toMatchObject({ detail: { kind: 'pickup', error: 'already_passed' } });
		expect(validateOrderSlots({ pickup: '12:15', return: '18:00' }, today, todayWindows, now)).toMatchObject({ ok: true });
	});

	it('requires the return after the pick-up on a same-day rental', () => {
		const sameDay = { fromDate: '2026-09-10', toDate: '2026-09-10' };
		const both = { pickup: [window('18:00', '20:00')], return: [window('18:00', '20:00')] };
		expect(validateOrderSlots({ pickup: '19:00', return: '19:00' }, sameDay, both, now)).toEqual({ ok: false, detail: { kind: 'return', error: 'return_before_pickup' } });
		expect(validateOrderSlots({ pickup: '19:00', return: '18:30' }, sameDay, both, now)).toMatchObject({ detail: { error: 'return_before_pickup' } });
		expect(validateOrderSlots({ pickup: '19:00', return: '19:15' }, sameDay, both, now)).toMatchObject({ ok: true });
	});
});

describe('orderSlotErrorMessage', () => {
	it('names the side in every message', () => {
		const errors: OrderSlotError[] = [
			{ kind: 'pickup', error: 'missing' },
			{ kind: 'pickup', error: 'not_offered' },
			{ kind: 'return', error: 'already_passed' },
		];
		expect(errors.map(orderSlotErrorMessage)).toEqual([
			'Choose a pick-up time.',
			'Your pick-up time is no longer offered that day — choose another.',
			'Your return time today has already passed — choose a later one.',
		]);
		expect(orderSlotErrorMessage({ kind: 'return', error: 'return_before_pickup' })).toMatch(/after the pick-up time/);
	});
});

describe('parseSlot', () => {
	it('keeps a valid HH:MM string only', () => {
		expect(parseSlot('09:30')).toBe('09:30');
		for (const value of ['9:30', '24:00', '', null, undefined, 930, ['09:30']]) {
			expect(parseSlot(value)).toBeNull();
		}
	});
});
