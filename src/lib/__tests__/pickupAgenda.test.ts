import { describe, expect, it } from 'vitest';
import { formatDayMonth, formatWeekRange, formatWeekdayShort, groupByWeek, isoWeekNumber, weekStartIso } from '../pickupAgenda';

describe('weekStartIso / isoWeekNumber', () => {
	it('starts weeks on Monday', () => {
		expect(weekStartIso('2026-12-07')).toBe('2026-12-07'); // Monday
		expect(weekStartIso('2026-12-13')).toBe('2026-12-07'); // Sunday
		expect(weekStartIso('2027-01-01')).toBe('2026-12-28');
	});

	it('numbers weeks per ISO 8601', () => {
		expect(isoWeekNumber('2026-12-07')).toBe(50);
		expect(isoWeekNumber('2027-01-03')).toBe(53); // 2026 has 53 ISO weeks
		expect(isoWeekNumber('2027-01-04')).toBe(1);
	});
});

describe('groupByWeek', () => {
	it('groups sorted rows into weeks and days, keeping their order', () => {
		const rows = [
			{ date: '2026-12-07', id: 1 },
			{ date: '2026-12-07', id: 2 },
			{ date: '2026-12-09', id: 3 },
			{ date: '2026-12-14', id: 4 },
		];
		const weeks = groupByWeek(rows);
		expect(weeks).toHaveLength(2);
		expect(weeks[0]).toMatchObject({ week: 50, start: '2026-12-07', end: '2026-12-13' });
		expect(weeks[0].days.map((day) => [day.date, day.rows.map((row) => row.id)])).toEqual([
			['2026-12-07', [1, 2]],
			['2026-12-09', [3]],
		]);
		expect(weeks[1].days[0].rows[0].id).toBe(4);
	});

	it('returns no weeks for no rows', () => {
		expect(groupByWeek([])).toEqual([]);
	});
});

describe('labels', () => {
	it('formats week ranges within and across months', () => {
		expect(formatWeekRange('2026-12-07', '2026-12-13')).toBe('7 – 13 Dec');
		expect(formatWeekRange('2026-12-28', '2027-01-03')).toBe('28 Dec – 3 Jan');
	});

	it('formats short weekday and day-month', () => {
		expect(formatWeekdayShort('2026-12-09')).toBe('Wed');
		expect(formatDayMonth('2026-12-09')).toBe('9 Dec');
	});
});
