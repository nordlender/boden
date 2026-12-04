import { describe, expect, it } from 'vitest';
import { isCompleteDay, SelectedPickupDays } from '../selectedPickupDaysState';

const filled = { startTime: '12:00', endTime: '14:00', where: 'Reception' };

describe('SelectedPickupDays', () => {
	it('adds a blank row for each newly selected date, sorted by date', () => {
		const state = new SelectedPickupDays();
		state.syncDates(['2026-12-10', '2026-12-08']);
		expect(state.rows.map((r) => [r.date, r.startTime, r.where])).toEqual([
			['2026-12-08', '', ''],
			['2026-12-10', '', ''],
		]);
		expect(state.dates()).toEqual(['2026-12-08', '2026-12-10']);
	});

	it('keeps existing rows (and what was typed) when the selection grows', () => {
		const state = new SelectedPickupDays();
		state.syncDates(['2026-12-08']);
		state.update(state.rows[0].key, filled);
		state.syncDates(['2026-12-08', '2026-12-09']);
		expect(state.rows).toHaveLength(2);
		expect(state.rows[0]).toMatchObject({ date: '2026-12-08', ...filled });
	});

	it('drops every row of a deselected date, extra time windows included', () => {
		const state = new SelectedPickupDays();
		state.syncDates(['2026-12-08', '2026-12-09']);
		state.addTime('2026-12-08');
		state.syncDates(['2026-12-09']);
		expect(state.rows.map((r) => r.date)).toEqual(['2026-12-09']);
	});

	it('keeps rows sharing a date in the order they were added', () => {
		const state = new SelectedPickupDays();
		state.syncDates(['2026-12-09']);
		state.addTime('2026-12-08');
		state.addTime('2026-12-09');
		const [first, second] = state.rows.filter((r) => r.date === '2026-12-09');
		expect(Number(first.key.slice(4))).toBeLessThan(Number(second.key.slice(4)));
		expect(state.rows[0].date).toBe('2026-12-08');
	});

	it("reports a date's last row going, so the calendar can deselect it", () => {
		const state = new SelectedPickupDays();
		state.syncDates(['2026-12-08']);
		state.addTime('2026-12-08');
		const [a, b] = state.rows;
		expect(state.remove(a.key)).toBe(false);
		expect(state.dates()).toEqual(['2026-12-08']);
		expect(state.remove(b.key)).toBe(true);
		expect(state.dates()).toEqual([]);
		expect(state.remove('missing')).toBe(false);
	});

	it('submits only when every row is complete', () => {
		const state = new SelectedPickupDays();
		state.syncDates(['2026-12-08', '2026-12-09']);
		const [a, b] = state.rows;
		state.update(a.key, filled);
		expect(state.toSubmission()).toBeNull();

		state.update(b.key, { startTime: '18:00', endTime: '20:00', where: 'Gym' });
		expect(state.toSubmission()).toEqual([
			{ date: '2026-12-08', ...filled },
			{ date: '2026-12-09', startTime: '18:00', endTime: '20:00', where: 'Gym' },
		]);
	});
});

describe('isCompleteDay', () => {
	const day = { date: '2026-12-08', ...filled };
	it.each([
		['complete', day, true],
		['missing a start', { ...day, startTime: '' }, false],
		['ending before it starts', { ...day, endTime: '11:00' }, false],
		['ending when it starts', { ...day, endTime: '12:00' }, false],
		['a blank "Where"', { ...day, where: '   ' }, false],
	])('%s → %s', (_label, input, expected) => {
		expect(isCompleteDay(input)).toBe(expected);
	});
});
